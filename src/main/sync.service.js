const { session: electronSession } = require('electron');

const QLVB_BASE = 'https://qlvb.tuyenquang.gov.vn';

class SyncService {
    constructor(browserManager, storageService, documentService) {
        this.browserManager = browserManager;
        this.storageService = storageService;
        this.documentService = documentService;
        this.mainWindow = null;
        this.syncTimer = null;
        this.isSyncing = false;
        this.lastSyncTime = null;
        this.syncInterval = 5 * 60 * 1000;

        this._incomingUrl = null;
        this._outgoingUrl = null;
        this._baseLoginUrl = null;
    }

    setBaseLoginUrl(url) {
        this._baseLoginUrl = url;
    }

    _getSession() {
        return electronSession.defaultSession;
    }

    start(mainWindow) {
        this.mainWindow = mainWindow;
        console.log('[SyncService] Starting auto-sync...');
        setTimeout(() => this.syncNow(mainWindow), 2000);
        this.syncTimer = setInterval(() => {
            this.syncNow(mainWindow);
        }, this.syncInterval);
    }

    stop() {
        if (this.syncTimer) {
            clearInterval(this.syncTimer);
            this.syncTimer = null;
        }
    }

    setSyncInterval(minutes) {
        this.syncInterval = parseInt(minutes) * 60 * 1000;
        if (this.syncTimer) {
            this.stop();
            this.start(this.mainWindow);
        }
    }

    getStatus() {
        const lastSync = this.storageService.getLastSync();
        return {
            isSyncing: this.isSyncing,
            lastSyncTime: lastSync ? lastSync.synced_at : null,
            interval: this.syncInterval / 60000
        };
    }

    async syncNow(mainWindow) {
        if (this.isSyncing) {
            return { success: false, error: 'Đang đồng bộ, vui lòng chờ' };
        }
        this.isSyncing = true;
        this.mainWindow = mainWindow || this.mainWindow;
        this._notifyUI({ type: 'sync:start' });

        try {
            let totalNew = 0;
            let totalDocs = 0;
            const errors = [];

            if (!this._incomingUrl || !this._outgoingUrl) {
                await this._discoverDocumentUrls();
            }

            if (this._incomingUrl) {
                try {
                    const r = await this._syncDocumentList('incoming', this._incomingUrl);
                    totalNew += r.newCount;
                    totalDocs += r.total;
                } catch (e) {
                    errors.push(`Văn bản đến: ${e.message}`);
                    console.error('[SyncService] Incoming error:', e.message);
                }
            }

            if (this._outgoingUrl) {
                try {
                    const r = await this._syncDocumentList('outgoing', this._outgoingUrl);
                    totalNew += r.newCount;
                    totalDocs += r.total;
                } catch (e) {
                    errors.push(`Văn bản đi: ${e.message}`);
                    console.error('[SyncService] Outgoing error:', e.message);
                }
            }

            if (!this._incomingUrl && !this._outgoingUrl) {
                errors.push('Chưa tìm được URL trang văn bản. Vui lòng đăng nhập lại.');
            }

            this.lastSyncTime = new Date().toISOString();
            this.storageService.logSync({
                sync_type: 'auto',
                status: errors.length === 0 ? 'success' : (totalDocs > 0 ? 'partial' : 'error'),
                new_count: totalNew,
                total_count: totalDocs,
                error: errors.join('; ') || null
            });

            const result = { success: true, newCount: totalNew, totalDocs, errors, syncTime: this.lastSyncTime };
            this._notifyUI({ type: 'sync:update', data: result });
            return result;

        } catch (err) {
            console.error('[SyncService] Fatal sync error:', err);
            this.storageService.logSync({ sync_type: 'auto', status: 'error', new_count: 0, total_count: 0, error: err.message });
            this._notifyUI({ type: 'sync:update', data: { success: false, error: err.message } });
            return { success: false, error: err.message };
        } finally {
            this.isSyncing = false;
        }
    }

    /**
     * Khám phá URLs trang văn bản từ menu hệ thống
     */
    async _discoverDocumentUrls() {
        // Thử fetch trang home sau khi đăng nhập
        const homeUrls = [];
        if (this._baseLoginUrl) homeUrls.push(this._baseLoginUrl);
        homeUrls.push(`${QLVB_BASE}/qlvbdh/main`);
        homeUrls.push(`${QLVB_BASE}/qlvbdh/`);
        homeUrls.push(`${QLVB_BASE}/qlvbdh/index`);

        for (const url of homeUrls) {
            try {
                const html = await this._fetchPage(url);
                if (!html || html.includes('form_login_qlvb')) continue;

                const inUrl = this._extractMenuUrl(html, ['vanbanDen', 'vbden', 'van-ban-den']);
                const outUrl = this._extractMenuUrl(html, ['vanbanDi', 'vbdi', 'van-ban-di']);

                if (inUrl) this._incomingUrl = inUrl.startsWith('http') ? inUrl : QLVB_BASE + inUrl;
                if (outUrl) this._outgoingUrl = outUrl.startsWith('http') ? outUrl : QLVB_BASE + outUrl;

                if (this._incomingUrl && this._outgoingUrl) {
                    console.log('[SyncService] Discovered URLs:', { in: this._incomingUrl, out: this._outgoingUrl });
                    return;
                }
            } catch (e) {
                console.warn('[SyncService] Home discovery failed:', url, e.message);
            }
        }

        // Thử trực tiếp các paths tiêu chuẩn eOffice
        const incoming = [`${QLVB_BASE}/qlvbdh/vbdh/vanbanDen`, `${QLVB_BASE}/qlvbdh/vbdh/vbden`];
        const outgoing = [`${QLVB_BASE}/qlvbdh/vbdh/vanbanDi`, `${QLVB_BASE}/qlvbdh/vbdh/vbdi`];

        for (const url of incoming) {
            if (this._incomingUrl) break;
            try {
                const html = await this._fetchPage(url);
                if (html && !html.includes('form_login_qlvb') && html.length > 2000) {
                    this._incomingUrl = url;
                    console.log('[SyncService] Incoming found:', url);
                }
            } catch (e) { /* continue */ }
        }

        for (const url of outgoing) {
            if (this._outgoingUrl) break;
            try {
                const html = await this._fetchPage(url);
                if (html && !html.includes('form_login_qlvb') && html.length > 2000) {
                    this._outgoingUrl = url;
                    console.log('[SyncService] Outgoing found:', url);
                }
            } catch (e) { /* continue */ }
        }
    }

    _extractMenuUrl(html, keywords) {
        const linkPattern = /href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let match;
        while ((match = linkPattern.exec(html)) !== null) {
            const href = match[1];
            const text = match[2].replace(/<[^>]+>/g, '').toLowerCase().trim();
            const hrefL = href.toLowerCase();
            for (const kw of keywords) {
                if (text.includes(kw.toLowerCase()) || hrefL.includes(kw.toLowerCase())) {
                    return href;
                }
            }
        }
        return null;
    }

    async _fetchPage(url) {
        const sess = this._getSession();
        const resp = await sess.fetch(url, {
            method: 'GET',
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'vi-VN,vi;q=0.9',
                'Referer': `${QLVB_BASE}/qlvbdh/main`,
            }
        });
        if (resp.status === 200) return await resp.text();
        throw new Error(`HTTP ${resp.status} for ${url}`);
    }

    async _syncDocumentList(type, url) {
        console.log(`[SyncService] Fetching ${type} from:`, url);
        const html = await this._fetchPage(url);

        if (html.includes('form_login_qlvb') || html.includes('id="userName"')) {
            throw new Error('Session hết hạn');
        }

        const documents = this._parseDocumentTable(html, type, url);
        console.log(`[SyncService] Parsed ${documents.length} ${type} docs`);

        let newCount = 0;
        for (const doc of documents) {
            try {
                const result = this.storageService.upsertDocument(doc);
                if (result && result.changes > 0) newCount++;
            } catch (e) { /* continue */ }
        }
        return { total: documents.length, newCount };
    }

    _parseDocumentTable(html, type, baseUrl) {
        const documents = [];
        if (!html) return documents;

        try {
            const tablePattern = /<table[^>]*>([\s\S]*?)<\/table>/gi;
            let tableMatch;
            let bestTable = null;
            let bestRowCount = 0;

            while ((tableMatch = tablePattern.exec(html)) !== null) {
                const content = tableMatch[1];
                const rowCount = (content.match(/<tr/gi) || []).length;
                if (rowCount > bestRowCount) {
                    bestRowCount = rowCount;
                    bestTable = content;
                }
            }

            if (!bestTable || bestRowCount < 2) return documents;

            const rows = bestTable.split(/<tr[^>]*>/i).slice(2);

            for (const row of rows) {
                if (!row.includes('<td')) continue;
                const cells = [];
                const cellPattern = /<td[^>]*>([\s\S]*?)<\/td>/gi;
                let cellMatch;
                while ((cellMatch = cellPattern.exec(row)) !== null) {
                    cells.push(cellMatch[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim());
                }
                if (cells.length < 3) continue;

                const linkMatch = row.match(/href=["']([^"']+)["']/);
                const linkUrl = linkMatch ? linkMatch[1] : '';
                const fullUrl = linkUrl
                    ? (linkUrl.startsWith('http') ? linkUrl : QLVB_BASE + (linkUrl.startsWith('/') ? linkUrl : '/' + linkUrl))
                    : '';

                const idMatch = linkUrl.match(/[?&](id|docId|vanbanId)=(\d+)/i) || row.match(/data-id=["'](\d+)["']/);
                const docIdNum = idMatch ? (idMatch[2] || idMatch[1]) : '';
                const docId = `${type}_${docIdNum || (cells[1] || Math.random().toString(36).substr(2, 8))}`.slice(0, 100).replace(/[^\w_]/g, '_');

                const doc = {
                    doc_id: docId,
                    type,
                    doc_number: cells[1] || cells[0] || '',
                    title: (cells[3] || cells[2] || '').slice(0, 500),
                    summary: (cells[3] || cells[2] || '').slice(0, 500),
                    sender: type === 'incoming' ? (cells[4] || '') : '',
                    receiver: type === 'outgoing' ? (cells[4] || '') : '',
                    issue_date: this._parseDate(cells[2]),
                    received_date: type === 'incoming' ? this._parseDate(cells[2]) : null,
                    due_date: null,
                    status: cells[cells.length - 1] || '',
                    status_text: cells[cells.length - 1] || 'Chờ xử lý',
                    priority: cells[5] || '',
                    doc_url: fullUrl,
                    attachment_url: '',
                    is_new: 1
                };

                if (doc.doc_number || doc.title) documents.push(doc);
            }
        } catch (err) {
            console.error('[SyncService] Parse error:', err.message);
        }

        return documents;
    }

    _parseDate(str) {
        if (!str) return null;
        const m1 = str.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
        if (m1) return `${m1[3]}-${m1[2].padStart(2, '0')}-${m1[1].padStart(2, '0')}`;
        const m2 = str.match(/(\d{4})[\/\-](\d{2})[\/\-](\d{2})/);
        if (m2) return str.slice(0, 10);
        return null;
    }

    resetUrls() {
        this._incomingUrl = null;
        this._outgoingUrl = null;
    }

    _notifyUI(data) {
        try {
            if (this.mainWindow && !this.mainWindow.isDestroyed()) {
                this.mainWindow.webContents.send('sync:update', data);
            }
        } catch (e) { /* ignore */ }
    }
}

module.exports = SyncService;
