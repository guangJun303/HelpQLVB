const path = require('path');
const { app, shell } = require('electron');
const fs = require('fs');

class DownloadService {
    constructor(storageService) {
        this.storageService = storageService;
        this.activeDownloads = new Map();
    }

    /**
     * Xử lý download request từ BrowserView (will-download event)
     */
    handleWillDownload(event, item, webContents, mainWindow) {
        const filename = item.getFilename();
        const downloadPath = this.storageService.getSetting('downloadPath', app.getPath('downloads'));
        const savePath = path.join(downloadPath, filename);

        item.setSavePath(savePath);

        const downloadId = Date.now();
        const dbId = this.storageService.addDownload({
            doc_id: null,
            filename,
            file_path: savePath,
            file_size: item.getTotalBytes(),
            status: 'downloading'
        });

        this.activeDownloads.set(downloadId, { item, dbId, filename });

        item.on('updated', (event, state) => {
            if (state === 'progressing') {
                const received = item.getReceivedBytes();
                const total = item.getTotalBytes();
                const percent = total > 0 ? Math.round((received / total) * 100) : 0;

                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('download:progress', {
                        downloadId,
                        filename,
                        percent,
                        received,
                        total,
                        status: 'downloading'
                    });
                }
            }
        });

        item.once('done', (event, state) => {
            const status = state === 'completed' ? 'completed' : 'failed';
            this.storageService.updateDownload(dbId, {
                status,
                file_size: item.getReceivedBytes()
            });
            this.activeDownloads.delete(downloadId);

            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('download:progress', {
                    downloadId,
                    filename,
                    percent: state === 'completed' ? 100 : 0,
                    status,
                    savePath: state === 'completed' ? savePath : null
                });
            }

            if (state === 'completed') {
                const autoOpen = this.storageService.getSetting('autoOpenDownloadFolder', 'false');
                if (autoOpen === 'true') {
                    shell.showItemInFolder(savePath);
                }
            }
        });
    }

    /**
     * Download file thông qua BrowserView
     */
    async downloadFile(mainWindow, url, filename) {
        try {
            if (!url) throw new Error('Không có URL để tải');

            // Trigger download trong hidden view
            const view = require('electron').BrowserWindow.getAllWindows()[0];

            // Sử dụng session download để giữ nguyên cookies
            const { session } = require('electron');
            await session.defaultSession.downloadURL(url);

            return { success: true, message: `Đang tải ${filename || 'file'}...` };
        } catch (err) {
            return { success: false, error: err.message };
        }
    }

    cancelDownload(downloadId) {
        const dl = this.activeDownloads.get(downloadId);
        if (dl) {
            dl.item.cancel();
            this.activeDownloads.delete(downloadId);
            return true;
        }
        return false;
    }
}

module.exports = DownloadService;
