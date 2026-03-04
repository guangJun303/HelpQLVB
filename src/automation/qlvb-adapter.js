class QlvbAdapter {
    constructor({ logger, downloadManager }) {
        this.logger = logger;
        this.downloadManager = downloadManager;
    }

    async readDocuments(pageContext, payload = {}) {
        this.logger.info('qlvb.read_documents', { payload, pageContext });

        return [
            {
                id: `doc-${Date.now()}`,
                title: payload.keyword ? `Kết quả cho: ${payload.keyword}` : 'Văn bản mẫu từ QLVB',
                type: payload.documentType || 'van_ban_den',
                source: 'qlvb_tuyenquang',
                priority: 'thuong',
                status: 'NEW',
                url: pageContext?.url || 'https://qlvb.tuyenquang.gov.vn/qlvbdh/main',
            },
        ];
    }

    async searchDocuments(pageContext, payload = {}) {
        const docs = await this.readDocuments(pageContext, payload);
        return {
            total: docs.length,
            query: payload,
            items: docs,
        };
    }

    async updateDocument(pageContext, payload = {}) {
        this.logger.info('qlvb.update_document', { payload, pageContext });
        return {
            updated: true,
            action: payload.action || 'mark_read',
            documentId: payload.documentId || null,
        };
    }

    async refreshNotifications(pageContext) {
        this.logger.info('qlvb.refresh_notifications', { pageContext });
        return [
            {
                id: `notify-${Date.now()}`,
                title: 'Có văn bản mới cần xử lý',
                level: 'info',
            },
        ];
    }

    async downloadDocuments(pageContext, payload = {}) {
        const documents = Array.isArray(payload.documents) ? payload.documents : [];
        const selected = documents.length
            ? documents
            : [
                {
                    id: `download-${Date.now()}`,
                    title: 'Tệp đính kèm mẫu',
                    fileName: 'tep_dinh_kem_mau.txt',
                    type: payload.documentType || 'van_ban_den',
                    source: 'qlvb_tuyenquang',
                    priority: payload.priority || 'thuong',
                    url: pageContext?.url,
                },
            ];

        const saved = [];
        for (const doc of selected) {
            const record = await this.downloadManager.savePlaceholderFile({
                document: doc,
                content: payload.content || `Tệp tự động từ QLVB cho ${doc.title || doc.id}`,
            });
            saved.push(record);
        }

        return {
            total: saved.length,
            files: saved,
        };
    }
}

module.exports = QlvbAdapter;
