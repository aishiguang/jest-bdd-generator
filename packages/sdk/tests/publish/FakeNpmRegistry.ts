import * as http from 'http';
import { AddressInfo } from 'net';

export interface PublishedVersion {
  version: string;
  tarball: Buffer;
}

const ID_TOKEN = `header.${Buffer.from(JSON.stringify({ repository_visibility: 'private' })).toString(
  'base64'
)}.signature`;
const NPM_TOKEN = 'short-lived-npm-token';

/**
 * Stands in for registry.npmjs.org and for GitHub's identity service, so a release can be rehearsed
 * without touching the real ones. It only accepts an upload that went through the trusted publishing
 * login: GitHub id token -> npm token exchange -> PUT with the exchanged token.
 *
 * The id token claims a private repository so that npm does not try to sign a provenance statement
 * with the real sigstore service.
 */
export class FakeNpmRegistry {
  public published: PublishedVersion[] = [];
  /** npm answers reads but refuses uploads */
  public refuseUploads = false;
  /** npm answers everything with an error */
  public down = false;

  private readonly _server: http.Server;
  private _versions: string[] = [];

  public constructor(private readonly _packageName: string) {
    this._server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const [status, body] = this._handle(req, Buffer.concat(chunks).toString());
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      });
    });
  }

  public async startAsync(): Promise<void> {
    await new Promise<void>((resolve) => this._server.listen(0, '127.0.0.1', resolve));
  }

  public async stopAsync(): Promise<void> {
    await new Promise((resolve) => this._server.close(resolve));
  }

  public reset(publishedVersion: string): void {
    this._versions = [publishedVersion];
    this.published = [];
    this.refuseUploads = false;
    this.down = false;
  }

  public get url(): string {
    return `http://127.0.0.1:${(this._server.address() as AddressInfo).port}/`;
  }

  /** What GitHub adds to the environment of a job that has the "id-token: write" permission. */
  public get idTokenEnvironment(): Record<string, string> {
    return {
      ACTIONS_ID_TOKEN_REQUEST_URL: `${this.url}github-id-token?api-version=2.0`,
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'github-request-token'
    };
  }

  private _handle(req: http.IncomingMessage, body: string): [number, unknown] {
    const url = new URL(req.url!, this.url);
    const token = req.headers.authorization?.replace(/^Bearer /, '');

    if (this.down) {
      return [500, { error: 'npm is down' }];
    }
    if (url.pathname === '/github-id-token') {
      return token === 'github-request-token' ? [200, { value: ID_TOKEN }] : [401, {}];
    }
    if (url.pathname === `/-/npm/v1/oidc/token/exchange/package/${this._packageName}`) {
      return token === ID_TOKEN ? [201, { token: NPM_TOKEN }] : [401, { message: 'bad id token' }];
    }
    if (url.pathname === `/${this._packageName}` && req.method === 'GET') {
      return [200, this._getPackument()];
    }
    if (url.pathname === `/${this._packageName}` && req.method === 'PUT') {
      return this._publish(token, JSON.parse(body));
    }
    return [404, { error: `not found: ${req.method} ${url.pathname}` }];
  }

  private _publish(token: string | undefined, manifest: any): [number, unknown] {
    if (token !== NPM_TOKEN) {
      return [401, { error: 'you must be logged in to publish packages' }];
    }
    if (this.refuseUploads) {
      return [403, { error: 'upload refused' }];
    }
    const [version] = Object.keys(manifest.versions);
    if (this._versions.includes(version)) {
      return [403, { error: `cannot publish over ${version}` }];
    }
    const [attachment] = Object.values<{ data: string }>(manifest._attachments);
    this._versions.push(version);
    this.published.push({ version, tarball: Buffer.from(attachment.data, 'base64') });
    return [201, { ok: true }];
  }

  private _getPackument(): unknown {
    const versions = {};
    for (const version of this._versions) {
      versions[version] = {
        name: this._packageName,
        version,
        dist: { tarball: `${this.url}${this._packageName}/-/${this._packageName}-${version}.tgz` }
      };
    }
    return {
      name: this._packageName,
      'dist-tags': { latest: this._versions[this._versions.length - 1] },
      versions
    };
  }
}
