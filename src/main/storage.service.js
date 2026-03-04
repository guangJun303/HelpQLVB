const path = require('path');
const fs = require('fs');
const os = require('os');

let { app } = require('electron');
// Graceful fallback for test environments
const DATA_DIR = (app && app.getPath) ? app.getPath('userData') : os.tmpdir();
const DB_FILE = path.join(DATA_DIR, 'helpqlvb_data.json');


class StorageService {
    constructor() {
        this.data = {
            documents: [],
            settings: {},
            credentials: null,
            downloads: [],
            syncLog: []
        };
        this._saveTimer = null;
        this._nextId = 1;
    }

    async init() {
        try {
            if (fs.existsSync(DB_FILE)) {
                const raw = fs.readFileSync(DB_FILE, 'utf8');
                this.data = { ...this.data, ...JSON.parse(raw) };
                // Tính nextId
                const allIds = [
                    ...this.data.documents.map(d => d.id || 0),
                    ...this.data.downloads.map(d => d.id || 0),
                    ...this.data.syncLog.map(d => d.id || 0)
                ];
                this._nextId = Math.max(0, ...allIds) + 1;
            }
            console.log('[StorageService] JSON storage OK:', DB_FILE);
        } catch (err) {
            console.error('[StorageService] Load error, starting fresh:', err.message);
        }
    }

    _save() {
        // Debounce saves
        if (this._saveTimer) clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => {
            try {
                const json = JSON.stringify(this.data, null, 2);
                fs.writeFileSync(DB_FILE, json, 'utf8');
            } catch (err) {
                console.error('[StorageService] Save error:', err.message);
            }
        }, 300);
    }

    _nextID() {
        return this._nextId++;
    }

    // ==================== DOCUMENTS ====================

    upsertDocument(doc) {
        const idx = this.data.documents.findIndex(d => d.doc_id === doc.doc_id);
        const now = new Date().toISOString();

        if (idx >= 0) {
            const existing = this.data.documents[idx];
            const statusChanged = existing.status !== doc.status;
            this.data.documents[idx] = {
                ...existing,
                ...doc,
                is_new: statusChanged ? 1 : existing.is_new,
                updated_at: now,
                id: existing.id
            };
            this._save();
            return { changes: statusChanged ? 1 : 0 };
        } else {
            this.data.documents.push({
                id: this._nextID(),
                ...doc,
                is_new: 1,
                created_at: now,
                updated_at: now
            });
            this._save();
            return { changes: 1 };
        }
    }

    getDocuments(type, { page = 1, search = '', status = '' } = {}) {
        const pageSize = 20;
        let docs = this.data.documents.filter(d => d.type === type);

        if (search) {
            const q = search.toLowerCase();
            docs = docs.filter(d =>
                (d.title || '').toLowerCase().includes(q) ||
                (d.doc_number || '').toLowerCase().includes(q) ||
                (d.sender || '').toLowerCase().includes(q) ||
                (d.summary || '').toLowerCase().includes(q)
            );
        }

        if (status) {
            docs = docs.filter(d =>
                (d.status_text || d.status || '').includes(status)
            );
        }

        // Sort by date desc
        docs.sort((a, b) => {
            const da = a.received_date || a.issue_date || a.created_at || '';
            const db = b.received_date || b.issue_date || b.created_at || '';
            return db.localeCompare(da);
        });

        const total = docs.length;
        const offset = (page - 1) * pageSize;
        return {
            data: docs.slice(offset, offset + pageSize),
            total,
            page,
            pageSize
        };
    }

    getDocumentStats() {
        const incoming = this.data.documents.filter(d => d.type === 'incoming');
        const outgoing = this.data.documents.filter(d => d.type === 'outgoing');
        return {
            incoming: {
                total: incoming.length,
                newCount: incoming.filter(d => d.is_new).length
            },
            outgoing: {
                total: outgoing.length,
                newCount: outgoing.filter(d => d.is_new).length
            }
        };
    }

    markDocumentRead(docId) {
        const doc = this.data.documents.find(d => d.doc_id === docId);
        if (doc) {
            doc.is_new = 0;
            this._save();
        }
    }

    // ==================== SETTINGS ====================

    getSetting(key, defaultValue = null) {
        return this.data.settings[key] !== undefined ? this.data.settings[key] : defaultValue;
    }

    setSetting(key, value) {
        this.data.settings[key] = value;
        this._save();
    }

    getAllSettings() {
        return { ...this.data.settings };
    }

    // ==================== CREDENTIALS ====================

    saveCredentials(username, password) {
        const enc = Buffer.from(`${username}:${password}`).toString('base64');
        this.data.credentials = { username, enc, saved_at: new Date().toISOString() };
        this._save();
    }

    getSavedCredentials() {
        if (!this.data.credentials) return null;
        try {
            const decoded = Buffer.from(this.data.credentials.enc, 'base64').toString('utf8');
            const colonIdx = decoded.indexOf(':');
            if (colonIdx < 0) return null;
            return {
                username: decoded.slice(0, colonIdx),
                password: decoded.slice(colonIdx + 1)
            };
        } catch { return null; }
    }

    clearCredentials() {
        this.data.credentials = null;
        this._save();
    }

    // ==================== DOWNLOADS ====================

    addDownload(download) {
        const id = this._nextID();
        this.data.downloads.unshift({
            id,
            ...download,
            downloaded_at: new Date().toISOString()
        });
        // Giữ tối đa 100 mục
        if (this.data.downloads.length > 100) this.data.downloads.length = 100;
        this._save();
        return id;
    }

    updateDownload(id, updates) {
        const idx = this.data.downloads.findIndex(d => d.id === id);
        if (idx >= 0) {
            this.data.downloads[idx] = { ...this.data.downloads[idx], ...updates };
            this._save();
        }
    }

    getDownloads() {
        return this.data.downloads.slice(0, 50);
    }

    // ==================== SYNC LOG ====================

    logSync(data) {
        this.data.syncLog.unshift({
            id: this._nextID(),
            synced_at: new Date().toISOString(),
            ...data
        });
        if (this.data.syncLog.length > 200) this.data.syncLog.length = 200;
        this._save();
    }

    getLastSync() {
        return this.data.syncLog.find(s => s.status === 'success') || null;
    }

    close() {
        if (this._saveTimer) {
            clearTimeout(this._saveTimer);
            // Final synchronous save
            try {
                fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf8');
            } catch (e) { /* ignore */ }
        }
    }
}

module.exports = StorageService;
