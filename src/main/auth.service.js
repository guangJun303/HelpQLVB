const { session: electronSession } = require('electron');

const QLVB_BASE = 'https://qlvb.tuyenquang.gov.vn';
const QLVB_LOGIN_URL = `${QLVB_BASE}/qlvbdh/main?lang=vi`;
const QLVB_POST_URL = `${QLVB_BASE}/qlvbdh/main`;
const CAPTCHA_URL = `${QLVB_BASE}/qlvbdh/public/captcha.jsp?type=create&value=`;

/**
 * AuthService v3 - HTTP POST trực tiếp qua Electron session.fetch()
 * Xử lý đúng captcha bắt buộc khi server yêu cầu (login_failed >= 1)
 */
class AuthService {
  constructor(browserManager, storageService) {
    this.browserManager = browserManager;
    this.storageService = storageService;
    this.isLoggedIn = false;
    this.currentUser = null;
    // Cache form fields từ lần GET gần nhất
    this._cachedFields = null;
    this._lastLoginPageHtml = null;
    this._lastCaptchaIssuedAt = 0;
    this._interactiveUsername = null;
    this._loginFailedCount = 0;
  }

  _getSession() {
    return electronSession.defaultSession;
  }

  /**
   * Bước 1: GET trang login - lấy cookies + form fields + login_failed count
   */
  async _fetchLoginPage() {
    const sess = this._getSession();
    const resp = await sess.fetch(QLVB_LOGIN_URL, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8',
      }
    });
    const html = await resp.text();
    this._lastLoginPageHtml = html;
    this._cachedFields = this._parseFormFields(html);
    console.log('[AuthService] Login page fetched, length:', html.length, 'status:', resp.status);
    return html;
  }

  /**
   * Parse tất cả input fields từ HTML form
   */
  _parseFormFields(html) {
    const fields = {};
    const re = /<input([^>]*)>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const attrs = m[1];
      const name = (attrs.match(/name=["']([^"']+)["']/) || [])[1];
      if (!name) continue;
      const value = (attrs.match(/value=["']([^"']*)["']/) || [])[1] || '';
      const id = (attrs.match(/id=["']([^"']+)["']/) || [])[1] || '';
      const type = (attrs.match(/type=["']([^"']+)["']/) || [])[1] || 'text';
      fields[name] = { name, value, id, type };
    }
    return fields;
  }

  _fieldByID(fields, id) {
    return Object.values(fields).find(f => f.id === id);
  }

  /**
   * Đọc login_failed count từ HTML (quyết định có hiện captcha không)
   */
  _getLoginFailedCount(html) {
    const m = html.match(/login_failed=['"](\d+)['"]/);
    return m ? parseInt(m[1]) : 0;
  }

  /**
   * Kiểm tra captcha có cần nhập không: 
   * Server bật captcha khi login_failed >= 1 HOẶC có nội dung trong txtCaptchaDiv
   */
  _needsCaptcha(html) {
    const loginFailed = this._getLoginFailedCount(html);
    if (loginFailed > 0) return true;
    const captchaDivMatch = html.match(/id="txtCaptchaDiv"[^>]*>([\s\S]*?)<\/div>/i);
    if (captchaDivMatch && captchaDivMatch[1].trim() !== '') return true;
    return false;
  }

  /**
   * Mở trang login web thật trong BrowserView để user thao tác trực tiếp
   */
  async startInteractiveLogin(mainWindow, username, password) {
    await this.browserManager.showWebView(mainWindow, QLVB_LOGIN_URL);
    const prefill = await this.browserManager.executeInWebView(`(() => {
      const user = document.getElementById('userName');
      const pass = document.getElementById('passWord');
      if (user) user.value = ${JSON.stringify(username || '')};
      if (pass) pass.value = ${JSON.stringify(password || '')};
      const captchaDiv = document.getElementById('txtCaptchaDiv');
      const captchaVisible = !!(captchaDiv && captchaDiv.textContent && captchaDiv.textContent.trim() !== '');
      return { captchaVisible, url: window.location.href };
    })()`);

    this._interactiveUsername = username || null;
    return {
      success: true,
      message: 'Đã mở trang web đăng nhập. Bạn nhập captcha (nếu có) và bấm Đăng nhập trên trang web.',
      ...prefill
    };
  }

  /**
   * Kiểm tra trạng thái đăng nhập từ trang web thật trong BrowserView
   */
  async checkInteractiveLogin(mainWindow) {
    if (!this.browserManager.hasWebView()) {
      return { success: true, loggedIn: false, pending: false, error: 'Chưa mở trang đăng nhập web.' };
    }

    const url = this.browserManager.getWebViewURL();
    const html = await this.browserManager.executeInWebView('document.documentElement.outerHTML');

    const hasLoginForm = html.includes('form_login_qlvb') || html.includes('id="userName"');
    if (!hasLoginForm) {
      this.isLoggedIn = true;
      this.currentUser = this._interactiveUsername || this.currentUser;
      this.browserManager.hideWebView(mainWindow);
      return {
        success: true,
        loggedIn: true,
        pending: false,
        redirectUrl: url,
        username: this.currentUser
      };
    }

    const errBlock = html.match(/id="errorLogin"[^>]*>([\s\S]*?)<\/div>/i);
    let errorText = '';
    if (errBlock && !errBlock[0].includes('display: none') && !errBlock[0].includes('display:none')) {
      errorText = errBlock[1].replace(/<[^>]+>/g, '').trim();
    }

    const wrongCaptcha = html.includes('Sai mã xác nhận') || html.includes('validSaiMaXacNhan');
    const requiresCaptcha = this._needsCaptcha(html);

    if (wrongCaptcha) {
      return {
        success: true,
        loggedIn: false,
        pending: true,
        requiresCaptcha: true,
        error: 'Sai mã xác nhận! Vui lòng nhập lại trên trang web.'
      };
    }

    if (errorText) {
      return {
        success: true,
        loggedIn: false,
        pending: true,
        requiresCaptcha,
        error: errorText
      };
    }

    return {
      success: true,
      loggedIn: false,
      pending: true,
      requiresCaptcha,
      message: 'Đang chờ bạn thao tác đăng nhập trên trang web...'
    };
  }

  async closeInteractiveLogin(mainWindow) {
    this.browserManager.hideWebView(mainWindow);
    return { success: true };
  }

  /**
   * Đăng nhập - HTTP POST trực tiếp với đúng cookies và fields
   */
  async login(username, password, captcha = '') {
    try {
      console.log('[AuthService] === Starting login ===');

      // QUAN TRỌNG: Nếu user đã nhập captcha thì KHÔNG fetch lại login page,
      // vì fetch mới sẽ tạo captcha mới làm mã user vừa nhập bị sai phiên.
      let html;
      let fields;
      if (captcha && this._lastLoginPageHtml && this._cachedFields) {
        html = this._lastLoginPageHtml;
        fields = this._cachedFields;
        console.log('[AuthService] Reusing cached login page/fields for captcha submit');
      } else {
        html = await this._fetchLoginPage();
        fields = this._cachedFields || this._parseFormFields(html);
      }

      const loginFailed = this._getLoginFailedCount(html);
      console.log('[AuthService] login_failed count:', loginFailed);

      // Tìm field names
      const userField = this._fieldByID(fields, 'userName');
      const passField = this._fieldByID(fields, 'passWord');
      const captchaField = this._fieldByID(fields, 'txtMaXacNhan');

      const userFieldName = userField ? userField.name : 'T3LbDc1XCBS.';
      const passFieldName = passField ? passField.name : 'DEtvDzTlDcO.';
      const captchaFieldName = captchaField ? captchaField.name : 'TFXwRBt44BLM6Etk';

      // Server có yêu cầu captcha không?
      const needsCaptcha = this._needsCaptcha(html);
      console.log('[AuthService] Needs captcha:', needsCaptcha, '| captcha provided:', !!captcha);

      if (needsCaptcha && !captcha) {
        console.log('[AuthService] → Server indicates captcha might be needed, but proceeding anyway as requested...');
      }

      // Build POST form data - gửi TẤT CẢ fields từ form + isSubmit cookie
      const formData = new URLSearchParams();

      // Thêm tất cả fields (giữ nguyên hidden tokens)
      for (const f of Object.values(fields)) {
        if (f.type === 'submit' || f.type === 'button') continue;
        formData.set(f.name, f.value || '');
      }

      // Override với thông tin thực
      formData.set(userFieldName, username);
      formData.set(passFieldName, password);
      formData.set('lang', 'vi');
      if (captcha && captchaFieldName) {
        formData.set(captchaFieldName, captcha);
      }

      // Nút submit (server một số loại cần nhận tên nút)
      formData.set('DzAYCBbw', 'Đăng nhập');

      console.log('[AuthService] Submitting login POST...');
      console.log('[AuthService] Fields:', Object.fromEntries(
        [...formData.entries()].map(([k, v]) => [k, k.includes('pass') || k === 'DEtvDzTlDcO.' ? '***' : v])
      ));

      // POST với cookie isSubmit=true (JS checkSubmit() set cookie này trước khi submit)
      const sess = this._getSession();
      await sess.cookies.set({ url: QLVB_BASE, name: 'isSubmit', value: 'true' });

      const postResp = await sess.fetch(QLVB_POST_URL, {
        method: 'POST',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Content-Type': 'application/x-www-form-urlencoded',
          'Referer': QLVB_LOGIN_URL,
          'Origin': QLVB_BASE,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8',
        },
        body: formData.toString(),
        redirect: 'follow'
      });

      const responseHTML = await postResp.text();
      const finalUrl = postResp.url;
      console.log('[AuthService] POST response URL:', finalUrl, '| status:', postResp.status);

      // Phân tích kết quả
      const result = this._analyzeLoginResult(finalUrl, responseHTML);
      console.log('[AuthService] Login result:', result);

      if (result.success) {
        this.isLoggedIn = true;
        this.currentUser = username;
        this._loginFailedCount = 0;
        return { success: true, username, redirectUrl: finalUrl };
      }

      return {
        success: false,
        error: result.error || 'Đăng nhập thất bại. Kiểm tra lại thông tin.',
        requiresCaptcha: result.requiresCaptcha
      };

    } catch (err) {
      console.error('[AuthService] Login exception:', err);
      return { success: false, error: `Lỗi kết nối: ${err.message}` };
    }
  }

  /**
   * Phân tích HTML/URL sau POST để xác định thành công/thất bại
   */
  _analyzeLoginResult(url, html) {
    // Kiểm tra có form đăng nhập không. Nếu KHÔNG có form đăng nhập -> thành công
    // QLVB có thể redirect đến token động dài: /qlvbdh/main?IyLlCc5f5w5fCES...
    const hasLoginForm = html.includes('form_login_qlvb') || html.includes('id="userName"');

    if (!hasLoginForm) {
      return { success: true };
    }

    // Kiểm tra dấu hiệu đã đăng nhập trong HTML
    const signals = ['đăng xuất', 'logout', 'treeMenu', 'menuLeft', 'vanbanDen', 'vbden', 'module='];
    const htmlL = html.toLowerCase();
    let hits = 0;
    for (const s of signals) {
      if (htmlL.includes(s.toLowerCase())) hits++;
    }
    if (hits >= 2) return { success: true };

    // Tìm lỗi cụ thể
    const errBlock = html.match(/id="errorLogin"[^>]*>([\s\S]*?)<\/div>/i);
    let errorText = '';
    if (errBlock) {
      // Chỉ lấy text nếu không có display:none
      if (!errBlock[0].includes('display: none') && !errBlock[0].includes('display:none')) {
        errorText = errBlock[1].replace(/<[^>]+>/g, '').trim();
      }
    }

    const wrongCaptcha = html.includes('Sai mã xác nhận') || html.includes('validSaiMaXacNhan');
    const hasVisibleCaptchaDiv = html.match(/id="txtCaptchaDiv"[^>]*>([\s\S]*?)<\/div>/i);
    const requiresCaptcha = wrongCaptcha || (hasVisibleCaptchaDiv && hasVisibleCaptchaDiv[1].trim() !== '');
    const loginFailed = this._getLoginFailedCount(html);

    if (wrongCaptcha) {
      return { success: false, error: 'Sai mã xác nhận! Vui lòng nhập lại.', requiresCaptcha: true };
    }

    return {
      success: false,
      error: errorText || (loginFailed > 0 ? `Đăng nhập thất bại. Trạng thái lỗi từ server.` : 'Sai tên đăng nhập hoặc mật khẩu'),
      requiresCaptcha
    };
  }

  /**
   * Lấy ảnh captcha bằng session.fetch (để có đúng SSL + Cookie)
   * Trả về chuỗi base64 data URI cho thẻ <img>
   */
  async getCaptchaImage() {
    try {
      await this._fetchLoginPage();
      const url = CAPTCHA_URL + Math.random().toString(36).substr(2);
      this._lastCaptchaIssuedAt = Date.now();

      const sess = this._getSession();
      const resp = await sess.fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          'Referer': QLVB_LOGIN_URL
        }
      });

      const contentType = resp.headers.get('content-type') || '';
      const arrayBuffer = await resp.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      console.log('[AuthService] Captcha response:', {
        status: resp.status,
        ok: resp.ok,
        contentType,
        bytes: buffer.length
      });

      // Trường hợp 1: server trả ảnh binary chuẩn
      if (resp.ok && contentType.toLowerCase().startsWith('image/')) {
        const base64 = buffer.toString('base64');
        const dataUri = `data:${contentType};base64,${base64}`;
        return { url: dataUri, timestamp: Date.now(), fallback: false };
      }

      // Trường hợp 2: QLVB trả text/html chứa payload: [TRUE]|<base64_jpeg>
      const rawText = buffer.toString('latin1').trim();
      const preview = rawText.slice(0, 180).replace(/\s+/g, ' ');
      console.warn('[AuthService] Captcha non-image payload preview =', preview);

      const matched = rawText.match(/^\s*\[TRUE\]\|([A-Za-z0-9+/=\r\n]+)\s*$/i);
      if (matched && matched[1]) {
        const b64 = matched[1].replace(/[\r\n\s]+/g, '');
        if (b64.length > 100) {
          return { url: `data:image/jpeg;base64,${b64}`, timestamp: Date.now(), fallback: false };
        }
      }

      // Fallback cuối cùng
      return { url: `${url}&t=${Date.now()}`, timestamp: Date.now(), fallback: true };

    } catch (err) {
      console.error('[AuthService] getCaptcha error:', err);
      return { url: `${CAPTCHA_URL}${Date.now()}`, timestamp: Date.now(), fallback: true };
    }
  }

  /**
   * Đăng xuất - xoá cookies
   */
  async logout() {
    try {
      this.isLoggedIn = false;
      this.currentUser = null;
      this._cachedFields = null;
      this._lastLoginPageHtml = null;
      this._interactiveUsername = null;
      const sess = this._getSession();
      await sess.clearStorageData({
        storages: ['cookies', 'localstorage', 'sessionstorage']
      });
    } catch (err) {
      console.error('[AuthService] Logout error:', err);
    }
  }

  async checkSession() {
    return this.isLoggedIn;
  }
}

module.exports = AuthService;
