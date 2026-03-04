class Logger {
    constructor({ maxEntries = 400 } = {}) {
        this.maxEntries = maxEntries;
        this.entries = [];
    }

    log(level, message, data = null) {
        const entry = {
            at: new Date().toISOString(),
            level,
            message,
            data,
        };

        this.entries.unshift(entry);
        if (this.entries.length > this.maxEntries) {
            this.entries.length = this.maxEntries;
        }

        const payload = data ? ` ${JSON.stringify(data)}` : '';
        // eslint-disable-next-line no-console
        console.log(`[${level.toUpperCase()}] ${message}${payload}`);
    }

    info(message, data) {
        this.log('info', message, data);
    }

    warn(message, data) {
        this.log('warn', message, data);
    }

    error(message, data) {
        this.log('error', message, data);
    }

    recent(limit = 120) {
        return this.entries.slice(0, limit);
    }
}

module.exports = Logger;
