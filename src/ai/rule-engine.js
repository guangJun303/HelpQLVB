class RuleEngine {
    evaluate(document) {
        const rules = [];
        const title = (document.title || '').toLowerCase();

        if (title.includes('khẩn') || title.includes('hoa toc')) {
            rules.push({
                code: 'PRIORITY_HIGH',
                score: 0.9,
                message: 'Văn bản có dấu hiệu ưu tiên cao',
            });
        }

        if ((document.type || '').includes('den')) {
            rules.push({
                code: 'INCOMING_DOC',
                score: 0.7,
                message: 'Văn bản đến cần kiểm tra xử lý',
            });
        }

        return rules;
    }
}

module.exports = RuleEngine;
