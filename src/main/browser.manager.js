const { BrowserView, BrowserWindow } = require('electron');

const QLVB_BASE_URL = 'https://qlvb.tuyenquang.gov.vn';

class BrowserManager {
    constructor() {
        this.hiddenView = null;     // BrowserView ẩn dùng cho scraping & auth
        this.webView = null;        // BrowserView hiển thị cho người dùng xem
        this.initialized = false;
    }

    /**
     * Lấy view ẩn (dùng trong background operations)
     */
    getHiddenView(mainWindow) {
        if (!this.hiddenView || this.hiddenView.isDestroyed?.()) {
            this.hiddenView = new BrowserView({
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    javascript: true,
                    images: false, // tắt load ảnh để tăng tốc scraping
                }
            });
            // Set kích thước 0 - ẩn hoàn toàn
            this.hiddenView.setBounds({ x: 0, y: 0, width: 0, height: 0 });
        }
        return this.hiddenView;
    }

    /**
     * Điều hướng view ẩn đến URL và chờ load xong
     */
    async navigateHidden(mainWindow, url, timeout = 15000) {
        const view = this.getHiddenView(mainWindow);

        // Đính view vào window nếu chưa có
        const views = mainWindow.getBrowserViews();
        if (!views.includes(view)) {
            mainWindow.addBrowserView(view);
        }

        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                reject(new Error(`Timeout: không tải được trang ${url}`));
            }, timeout);

            view.webContents.once('did-finish-load', () => {
                clearTimeout(timer);
                resolve();
            });

            view.webContents.once('did-fail-load', (event, errorCode, errorDescription) => {
                clearTimeout(timer);
                reject(new Error(`Lỗi tải trang: ${errorDescription}`));
            });

            view.webContents.loadURL(url);
        });
    }

    /**
     * Chạy JS trong view ẩn và trả kết quả
     */
    async executeInHidden(mainWindow, jsCode) {
        const view = this.getHiddenView(mainWindow);
        return await view.webContents.executeJavaScript(jsCode);
    }

    /**
     * Lấy HTML của trang hiện tại trong view ẩn
     */
    async getPageHTML(mainWindow) {
        return await this.executeInHidden(mainWindow, 'document.documentElement.outerHTML');
    }

    /**
     * Lấy URL hiện tại trong view ẩn
     */
    getCurrentURL(mainWindow) {
        const view = this.getHiddenView(mainWindow);
        return view.webContents.getURL();
    }

    /**
     * Lấy cookies cho domain QLVB
     */
    async getQLVBCookies(mainWindow) {
        const view = this.getHiddenView(mainWindow);
        const cookies = await view.webContents.session.cookies.get({
            domain: 'qlvb.tuyenquang.gov.vn'
        });
        return cookies;
    }

    /**
     * Hiển thị WebView cho người dùng xem trang QLVB trực tiếp
     */
    async showWebView(mainWindow, url) {
        if (!this.webView || this.webView.isDestroyed?.()) {
            this.webView = new BrowserView({
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    javascript: true,
                    images: true,
                }
            });
        }

        const bounds = mainWindow.getBounds();
        const headerHeight = 60; // Header toolbar height

        const views = mainWindow.getBrowserViews();
        if (!views.includes(this.webView)) {
            mainWindow.addBrowserView(this.webView);
        }

        this.webView.setBounds({
            x: 0,
            y: headerHeight,
            width: bounds.width,
            height: bounds.height - headerHeight
        });

        this.webView.setAutoResize({ width: true, height: true });

        const targetUrl = url || QLVB_BASE_URL;
        await this.webView.webContents.loadURL(targetUrl);
    }

    hasWebView() {
        return !!(this.webView && !this.webView.isDestroyed?.());
    }

    getWebViewURL() {
        if (!this.hasWebView()) return '';
        return this.webView.webContents.getURL();
    }

    /**
     * Ẩn WebView
     */
    hideWebView(mainWindow) {
        if (this.webView && !this.webView.isDestroyed?.()) {
            mainWindow.removeBrowserView(this.webView);
        }
    }

    /**
     * Thực thi JS trong view hiển thị
     */
    async executeInWebView(jsCode) {
        if (!this.webView || this.webView.isDestroyed?.()) {
            throw new Error('WebView chưa được khởi tạo');
        }
        return await this.webView.webContents.executeJavaScript(jsCode);
    }

    /**
     * Chờ cho đến khi URL trong hidden view thay đổi
     */
    async waitForNavigation(mainWindow, expectedUrlPattern, timeout = 15000) {
        const view = this.getHiddenView(mainWindow);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                view.webContents.removeListener('did-navigate', onNavigate);
                reject(new Error('Navigation timeout'));
            }, timeout);

            const onNavigate = (event, url) => {
                if (!expectedUrlPattern || url.includes(expectedUrlPattern)) {
                    clearTimeout(timer);
                    view.webContents.removeListener('did-navigate', onNavigate);
                    resolve(url);
                }
            };

            view.webContents.on('did-navigate', onNavigate);
        });
    }

    destroy() {
        try {
            if (this.hiddenView && !this.hiddenView.isDestroyed?.()) {
                this.hiddenView.webContents.session.clearStorageData();
            }
        } catch (e) { /* ignore */ }
    }
}

module.exports = BrowserManager;
