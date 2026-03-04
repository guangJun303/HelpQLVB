const { z } = require('zod');

const CommandSchema = z.object({
    id: z.string().min(1),
    command: z.enum(['READ', 'SEARCH', 'DOWNLOAD', 'UPDATE', 'REFRESH_NOTIFICATIONS']),
    payload: z.record(z.any()).optional().default({}),
    meta: z.record(z.any()).optional().default({}),
});

class CommandBus {
    constructor({ logger, auditLog, db, automationRunner, documentIntelligence, downloadManager }) {
        this.logger = logger;
        this.auditLog = auditLog;
        this.db = db;
        this.automationRunner = automationRunner;
        this.documentIntelligence = documentIntelligence;
        this.downloadManager = downloadManager;
        this.stats = {
            total: 0,
            success: 0,
            failed: 0,
            queued: 0,
        };
    }

    async execute(rawCommand) {
        this.stats.total += 1;
        this.stats.queued += 1;

        const command = CommandSchema.parse(rawCommand);
        const startedAt = Date.now();

        this.auditLog.add({
            category: 'command.received',
            commandId: command.id,
            command: command.command,
            payload: command.payload,
        });

        try {
            const result = await this.route(command);
            this.stats.success += 1;
            this.auditLog.add({
                category: 'command.success',
                commandId: command.id,
                command: command.command,
                elapsedMs: Date.now() - startedAt,
            });

            await this.db.insertCommandLog({
                commandId: command.id,
                command: command.command,
                status: 'SUCCESS',
                payload: command.payload,
                result,
            });

            return {
                ok: true,
                id: command.id,
                command: command.command,
                result,
            };
        } catch (error) {
            this.stats.failed += 1;
            this.logger.error('command.failed', {
                commandId: command.id,
                command: command.command,
                error: error.message,
            });

            this.auditLog.add({
                category: 'command.failed',
                commandId: command.id,
                command: command.command,
                error: error.message,
            });

            await this.db.insertCommandLog({
                commandId: command.id,
                command: command.command,
                status: 'FAILED',
                payload: command.payload,
                result: { error: error.message },
            });

            return {
                ok: false,
                id: command.id,
                command: command.command,
                error: error.message,
            };
        } finally {
            this.stats.queued = Math.max(0, this.stats.queued - 1);
        }
    }

    async route(command) {
        switch (command.command) {
            case 'READ': {
                const documents = await this.automationRunner.readDocuments(command.payload);
                const insights = await this.documentIntelligence.analyzeBatch(documents);
                return { documents, insights };
            }
            case 'SEARCH': {
                return this.automationRunner.searchDocuments(command.payload);
            }
            case 'DOWNLOAD': {
                return this.automationRunner.downloadDocuments(command.payload);
            }
            case 'UPDATE': {
                return this.automationRunner.updateDocument(command.payload);
            }
            case 'REFRESH_NOTIFICATIONS': {
                const notifications = await this.automationRunner.refreshNotifications(command.payload);
                return { notifications };
            }
            default:
                throw new Error(`Unsupported command: ${command.command}`);
        }
    }

    getStats() {
        return { ...this.stats };
    }
}

module.exports = CommandBus;
