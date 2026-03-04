const fs = require('fs');
const path = require('path');

class StorageDb {
    constructor({ rootDir, logger }) {
        this.rootDir = rootDir;
        this.logger = logger;
        this.dbPath = path.join(rootDir, 'metadata.json');
        this.state = {
            commands: [],
            downloads: [],
            notifications: [],
        };
    }

    async init() {
        await fs.promises.mkdir(this.rootDir, { recursive: true });
        try {
            const content = await fs.promises.readFile(this.dbPath, 'utf8');
            this.state = JSON.parse(content);
        } catch (error) {
            await this.flush();
        }
        this.logger.info('storage.initialized', { dbPath: this.dbPath });
    }

    async flush() {
        await fs.promises.writeFile(this.dbPath, JSON.stringify(this.state, null, 2), 'utf8');
    }

    async insertCommandLog(entry) {
        this.state.commands.unshift({
            at: new Date().toISOString(),
            ...entry,
        });
        this.state.commands = this.state.commands.slice(0, 1000);
        await this.flush();
    }

    async insertDownload(entry) {
        this.state.downloads.unshift({
            at: new Date().toISOString(),
            ...entry,
        });
        this.state.downloads = this.state.downloads.slice(0, 2000);
        await this.flush();
    }

    async setNotifications(list) {
        this.state.notifications = list;
        await this.flush();
    }

    getSnapshot() {
        return this.state;
    }

    async close() {
        await this.flush();
    }
}

module.exports = StorageDb;
