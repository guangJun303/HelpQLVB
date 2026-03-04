class AuditLogService {
    constructor({ logger }) {
        this.logger = logger;
        this.events = [];
        this.maxEvents = 300;
    }

    add(event) {
        const normalized = {
            id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
            at: new Date().toISOString(),
            ...event,
        };

        this.events.unshift(normalized);
        if (this.events.length > this.maxEvents) {
            this.events.length = this.maxEvents;
        }

        this.logger.info('audit.event', normalized);
        return normalized;
    }

    list(limit = 50) {
        return this.events.slice(0, limit);
    }
}

module.exports = AuditLogService;
