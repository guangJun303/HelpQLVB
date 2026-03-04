const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class DownloadManager {
    constructor({ logger, folderPolicy, indexer }) {
        this.logger = logger;
        this.folderPolicy = folderPolicy;
        this.indexer = indexer;
    }

    async savePlaceholderFile({ document, content = '' }) {
        const folder = await this.folderPolicy.ensureFolder({
            type: document.type || 'van_ban',
            source: document.source || 'qlvb',
            priority: document.priority || 'thuong',
        });

        const fileName = this.normalizeFileName(document.fileName || `${document.id || 'document'}.txt`);
        const filePath = path.join(folder, fileName);
        await fs.promises.writeFile(filePath, content || `Document: ${document.title || ''}`, 'utf8');

        const checksum = this.createChecksum(content || document.title || fileName);
        const record = {
            id: document.id || `${Date.now()}`,
            title: document.title || fileName,
            filePath,
            checksum,
            savedAt: new Date().toISOString(),
            sourceUrl: document.url || null,
        };

        this.indexer.add(record);
        this.logger.info('download.saved', { filePath });
        return record;
    }

    normalizeFileName(name) {
        return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'download.txt';
    }

    createChecksum(text) {
        return crypto.createHash('sha256').update(text).digest('hex');
    }
}

module.exports = DownloadManager;
