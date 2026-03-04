class AiProvider {
    constructor({ logger }) {
        this.logger = logger;
    }

    async summarize(document) {
        this.logger.info('ai.provider.summarize', { documentId: document.id || null });
        const text = document.title || 'Không có tiêu đề';
        return `Tóm tắt tự động: ${text}`;
    }
}

module.exports = AiProvider;
