const path = require('path');
const fs = require('fs');

class FolderPolicy {
    constructor({ downloadRoot }) {
        this.downloadRoot = downloadRoot;
    }

    resolveFolder(meta = {}) {
        const type = this.sanitize(meta.type || 'khac');
        const source = this.sanitize(meta.source || 'chua_phan_loai');
        const priority = this.sanitize(meta.priority || 'thuong');

        const now = new Date();
        const year = `${now.getFullYear()}`;
        const month = `${now.getMonth() + 1}`.padStart(2, '0');

        return path.join(this.downloadRoot, type, source, priority, year, month);
    }

    async ensureFolder(meta = {}) {
        const folder = this.resolveFolder(meta);
        await fs.promises.mkdir(folder, { recursive: true });
        return folder;
    }

    sanitize(value) {
        return String(value)
            .toLowerCase()
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9._-]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'khac';
    }
}

module.exports = FolderPolicy;
