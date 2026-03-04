class DocumentIntelligence {
    constructor({ provider, ruleEngine, logger }) {
        this.provider = provider;
        this.ruleEngine = ruleEngine;
        this.logger = logger;
    }

    async analyze(document) {
        const rules = this.ruleEngine.evaluate(document);
        const summary = await this.provider.summarize(document);

        const recommendation = rules.length
            ? 'Xem xét xử lý sớm theo rule ưu tiên.'
            : 'Theo dõi và xử lý theo quy trình thông thường.';

        const result = {
            id: document.id,
            summary,
            rules,
            recommendation,
        };

        this.logger.info('ai.document_analyzed', { id: document.id, ruleCount: rules.length });
        return result;
    }

    async analyzeBatch(documents = []) {
        const results = [];
        for (const document of documents) {
            results.push(await this.analyze(document));
        }
        return results;
    }
}

module.exports = DocumentIntelligence;
