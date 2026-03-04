const path = require('path');
const fs = require('fs');
const Logger = require('../observability/logger');
const AuthTokenService = require('../security/auth-token');
const AuditLogService = require('../security/audit-log');
const CommandBus = require('./command-bus');
const SessionManager = require('./session-manager');
const DownloadManager = require('../automation/download-manager');
const QlvbAdapter = require('../automation/qlvb-adapter');
const PlaywrightRunner = require('../automation/playwright-runner');
const StorageDb = require('../storage/db');
const FolderPolicy = require('../storage/folder-policy');
const Indexer = require('../storage/indexer');
const RuleEngine = require('../ai/rule-engine');
const DocumentIntelligence = require('../ai/document-intelligence');
const AiProvider = require('../ai/provider');
const ControlServer = require('./server');

class DesktopBrainApp {
    constructor({ appName, userDataPath }) {
        this.appName = appName;
        this.userDataPath = userDataPath;

        this.logger = new Logger();
        this.storageRoot = path.join(userDataPath, 'brain-data');
        this.downloadRoot = path.join(this.storageRoot, 'downloads');
        this.tokenFilePath = path.join(this.storageRoot, 'pairing.token');

        this.authTokenService = new AuthTokenService({ tokenFilePath: this.tokenFilePath });
        this.auditLog = new AuditLogService({ logger: this.logger });

        this.db = new StorageDb({ rootDir: this.storageRoot, logger: this.logger });
        this.folderPolicy = new FolderPolicy({ downloadRoot: this.downloadRoot });
        this.indexer = new Indexer({ logger: this.logger });
        this.downloadManager = new DownloadManager({
            logger: this.logger,
            folderPolicy: this.folderPolicy,
            indexer: this.indexer,
        });

        this.sessionManager = new SessionManager({ logger: this.logger });
        this.qlvbAdapter = new QlvbAdapter({ logger: this.logger, downloadManager: this.downloadManager });
        this.playwrightRunner = new PlaywrightRunner({
            logger: this.logger,
            sessionManager: this.sessionManager,
            qlvbAdapter: this.qlvbAdapter,
        });

        this.aiProvider = new AiProvider({ logger: this.logger });
        this.ruleEngine = new RuleEngine();
        this.documentIntelligence = new DocumentIntelligence({
            provider: this.aiProvider,
            ruleEngine: this.ruleEngine,
            logger: this.logger,
        });

        this.commandBus = new CommandBus({
            logger: this.logger,
            auditLog: this.auditLog,
            db: this.db,
            automationRunner: this.playwrightRunner,
            documentIntelligence: this.documentIntelligence,
            downloadManager: this.downloadManager,
        });

        this.controlServer = new ControlServer({
            logger: this.logger,
            authTokenService: this.authTokenService,
            commandBus: this.commandBus,
            host: '127.0.0.1',
            port: 18977,
        });

        this.running = false;
    }

    async start() {
        await fs.promises.mkdir(this.storageRoot, { recursive: true });
        await fs.promises.mkdir(this.downloadRoot, { recursive: true });

        await this.authTokenService.init();
        await this.db.init();
        await this.controlServer.start();

        this.running = true;
        this.logger.info('brain.started', {
            appName: this.appName,
            storageRoot: this.storageRoot,
            port: this.controlServer.getPort(),
        });
    }

    async stop() {
        if (!this.running) {
            return;
        }

        await this.controlServer.stop();
        await this.playwrightRunner.dispose();
        await this.db.close();
        this.running = false;
        this.logger.info('brain.stopped');
    }

    getStatus() {
        return {
            appName: this.appName,
            running: this.running,
            server: {
                host: '127.0.0.1',
                port: this.controlServer.getPort(),
            },
            sessions: this.sessionManager.getStatus(),
            commandStats: this.commandBus.getStats(),
            storagePath: this.storageRoot,
            downloadsPath: this.downloadRoot,
            audits: this.auditLog.list(30),
        };
    }

    getRecentLogs() {
        return this.logger.recent(120);
    }

    getControlPort() {
        return this.controlServer.getPort();
    }

    getPairingToken() {
        return this.authTokenService.getToken();
    }

    getStoragePath() {
        return this.storageRoot;
    }

    async rotatePairingToken() {
        return this.authTokenService.rotate();
    }
}

module.exports = DesktopBrainApp;
