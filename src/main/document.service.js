const { session: electronSession } = require('electron');

const QLVB_BASE = 'https://qlvb.tuyenquang.gov.vn';

class DocumentService {
  constructor(browserManager, storageService) {
    this.browserManager = browserManager;
    this.storageService = storageService;
  }

  _getSession() {
    return electronSession.defaultSession;
  }

  /**
   * Mở trang chi tiết văn bản trong WebView hiển thị cho người dùng
   */
  async openDocumentDetail(mainWindow, docId, url) {
    if (!url) {
      throw new Error('Không có URL văn bản để mở');
    }
    const fullUrl = url.startsWith('http') ? url : QLVB_BASE + url;
    this.browserManager.showWebView(mainWindow, fullUrl);
    this.storageService.markDocumentRead(docId);
    return { success: true };
  }

  /**
   * Xử lý văn bản qua WebView
   */
  async processDocument(docId, url, action, note = '') {
    try {
      const { BrowserWindow } = require('electron');
      const mainWindow = BrowserWindow.getAllWindows()[0];

      if (!url) throw new Error('Không có URL văn bản');
      const fullUrl = url.startsWith('http') ? url : QLVB_BASE + url;

      // Hiển thị trang trong WebView
      this.browserManager.showWebView(mainWindow, fullUrl);
      await this._sleep(2000);

      if (!action) {
        return { success: true, message: 'Đã mở trang văn bản trong WebView' };
      }

      // Thực hiện hành động qua WebView JS
      const result = await this.browserManager.executeInWebView(`
        (function() {
          try {
            const actionMap = {
              'approve': ['duyệt', 'xác nhận', 'đồng ý', 'phê duyệt', 'approve'],
              'forward': ['chuyển', 'chuyển xử lý', 'forward'],
              'reject': ['từ chối', 'trả lại', 'reject'],
              'sign': ['ký số', 'ký', 'sign']
            };
            const keywords = actionMap[${JSON.stringify(action)}] || [${JSON.stringify(action)}];
            const btns = document.querySelectorAll('button, input[type="button"], input[type="submit"], a.btn, .btn');
            for (const btn of btns) {
              const text = (btn.textContent || btn.value || '').toLowerCase().trim();
              for (const kw of keywords) {
                if (text.includes(kw.toLowerCase())) {
                  btn.click();
                  return { ok: true, clicked: btn.textContent || btn.value };
                }
              }
            }
            return { ok: false, msg: 'Không tìm thấy nút xử lý' };
          } catch(e) {
            return { ok: false, msg: e.message };
          }
        })()
      `);

      if (result && result.ok) {
        if (note) {
          await this._sleep(500);
          await this.browserManager.executeInWebView(`
            (function() {
              const tas = document.querySelectorAll('textarea');
              for (const ta of tas) {
                if (ta.offsetParent !== null) {
                  ta.value = ${JSON.stringify(note)};
                  ta.dispatchEvent(new Event('input', {bubbles:true}));
                  break;
                }
              }
            })()
          `);
        }
        return { success: true, message: `Đã thực hiện: ${result.clicked}` };
      }

      return { success: false, error: result ? result.msg : 'Không thực hiện được' };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

module.exports = DocumentService;
