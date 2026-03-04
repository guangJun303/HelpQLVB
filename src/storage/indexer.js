class Indexer {
    constructor({ logger }) {
        this.logger = logger;
        this.byChecksum = new Map();
        this.byPath = new Map();
    }

    add(record) {
        if (record.checksum) {
            this.byChecksum.set(record.checksum, record);
        }
        this.byPath.set(record.filePath, record);
        this.logger.info('indexer.added', { filePath: record.filePath });
    }

    findByChecksum(checksum) {
        return this.byChecksum.get(checksum) || null;
    }

    findByPath(filePath) {
        return this.byPath.get(filePath) || null;
    }

    all() {
        return [...this.byPath.values()];
    }
}

module.exports = Indexer;
