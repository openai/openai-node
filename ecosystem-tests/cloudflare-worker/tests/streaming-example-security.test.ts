import { URL } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it } from '@jest/globals';

interface ExampleRequest {
	body: string;
	get: (name: string) => string | undefined;
}

interface ExampleResponse {
	body: string;
	headers: Record<string, string>;
	statusCode: number;
	ended: boolean;
	status: (code: number) => this;
	set: (name: string, value: string) => this;
	header: (name: string, value: string) => this;
	send: (body: string) => this;
	write: (chunk: string) => boolean;
	end: () => this;
}

type Route = (request: ExampleRequest, response: ExampleResponse) => Promise<void>;
type Middleware = (request: ExampleRequest, response: ExampleResponse, next: () => void) => void;
interface TlsOptions {
	cert: Buffer;
	key: Buffer;
}

interface Runtime {
	apiCalls: number;
	bodyParserCalls: number;
	clientsCreated: number;
	httpListenCalls: unknown[][];
	listenCalls: unknown[][];
	middleware: Middleware[];
	tlsServers: { options: TlsOptions }[];
	routeHandler?: Route;
	error?: unknown;
}

const examples = ['stream-to-client-express.ts', 'stream-to-client-raw.ts'];
const strongToken = '0123456789abcdef0123456789abcdef';
const certificatePath = 'synthetic-certificate.pem';
const privateKeyPath = 'synthetic-private-key.pem';
const tlsEnvironment = {
	OPENAI_EXAMPLE_HOST: '0.0.0.0',
	OPENAI_EXAMPLE_ALLOW_REMOTE: 'true',
	OPENAI_EXAMPLE_AUTH_TOKEN: strongToken,
	OPENAI_EXAMPLE_TLS_CERT_FILE: certificatePath,
	OPENAI_EXAMPLE_TLS_KEY_FILE: privateKeyPath,
};

async function* completionStream() {
	yield { choices: [{ delta: { content: 'mock completion' } }] };
}

async function loadExample(filename: string, environment: Record<string, string | undefined> = {}) {
	const runtime: Runtime = {
		apiCalls: 0,
		bodyParserCalls: 0,
		clientsCreated: 0,
		httpListenCalls: [],
		listenCalls: [],
		middleware: [],
		tlsServers: [],
	};
	const { httpListenCalls, listenCalls, middleware, tlsServers } = runtime;

	const app = {
		use(handler: Middleware) {
			middleware.push(handler);
			return app;
		},
		post(_path: string, handler: Route) {
			runtime.routeHandler = handler;
			return app;
		},
		listen(...args: unknown[]) {
			listenCalls.push(args);
			httpListenCalls.push(args);
			return app;
		},
	};

	const express = Object.assign(() => app, {
		text: (): Middleware => (_request, _response, next) => {
			runtime.bodyParserCalls += 1;
			return next();
		},
	});

	class OpenAI {
		constructor() {
			runtime.clientsCreated += 1;
		}

		chat = {
			completions: {
				stream: () => {
					runtime.apiCalls += 1;
					return {
						async *toReadableStream() {
							yield 'mock completion';
						},
					};
				},
				create: () => {
					runtime.apiCalls += 1;
					return completionStream();
				},
			},
		};
	}

	const context = createContext({
		Buffer,
		console: { error() {}, log() {} },
		process: { env: environment },
	});
	const sourceURL = new URL(`../../../examples/chat-completions/${filename}`, import.meta.url);
	const source = ts.transpileModule(await readFile(sourceURL, 'utf-8'), {
		compilerOptions: {
			module: ts.ModuleKind.ES2022,
			target: ts.ScriptTarget.ES2022,
		},
		fileName: filename,
	}).outputText;
	const sourceModule = new SourceTextModule(source, { context, identifier: sourceURL.href });
	const mockModules = new Map<string, Record<string, unknown>>([
		['openai', { default: OpenAI }],
		['express', { default: express }],
		['node:crypto', { timingSafeEqual }],
		['node:events', { once }],
		[
			'node:fs',
			{
				readFileSync(candidate: string) {
					if (candidate === certificatePath) {
						return Buffer.from('synthetic TLS certificate');
					}
					if (candidate === privateKeyPath) {
						return Buffer.from('synthetic TLS private key');
					}
					throw new Error('Missing TLS fixture');
				},
			},
		],
		[
			'node:https',
			{
				createServer(options: TlsOptions, listener: unknown) {
					const server = {
						options,
						listener,
						listen(...args: unknown[]) {
							listenCalls.push(args);
							return server;
						},
					};
					tlsServers.push(server);
					return server;
				},
			},
		],
	]);

	await sourceModule.link((specifier) => {
		const exports = mockModules.get(specifier);

		if (!exports) {
			throw new Error(`Unexpected example import: ${specifier}`);
		}

		return new SyntheticModule(
			Object.keys(exports),
			function initializeMockModule() {
				for (const [name, value] of Object.entries(exports)) {
					this.setExport(name, value);
				}
			},
			{ context },
		);
	});

	try {
		await sourceModule.evaluate();
	} catch (error) {
		runtime.error = error;
	}

	return runtime;
}

async function requestExample(
	runtime: Runtime,
	authorization?: string,
	headers: Record<string, string | undefined> = {},
) {
	const request: ExampleRequest = {
		body: 'hello',
		get(name) {
			const normalizedName = name.toLowerCase();
			return normalizedName === 'authorization' ? authorization : headers[normalizedName];
		},
	};
	const response: ExampleResponse = {
		body: '',
		headers: {},
		statusCode: 200,
		ended: false,
		status(code) {
			this.statusCode = code;
			return this;
		},
		set(name, value) {
			this.headers[name.toLowerCase()] = value;
			return this;
		},
		header(name, value) {
			return this.set(name, value);
		},
		send(body) {
			this.body = body;
			this.ended = true;
			return this;
		},
		write(chunk) {
			this.body += chunk;
			return true;
		},
		end() {
			this.ended = true;
			return this;
		},
	};

	let index = 0;
	let routePromise: Promise<void> | undefined;
	const dispatch = (): void => {
		if (index < runtime.middleware.length) {
			const currentMiddleware = runtime.middleware[index];
			index += 1;
			return currentMiddleware(request, response, dispatch);
		}
		if (!runtime.routeHandler) {throw new Error('Missing example route');}
		routePromise = runtime.routeHandler(request, response);
	};

	dispatch();
	await routePromise;
	return response;
}

describe.each(examples)('%s streaming proxy security', (filename) => {
	it('binds to IPv4 loopback by default and preserves local streaming', async () => {
		const runtime = await loadExample(filename);

		expect(runtime.error).toBeUndefined();
		expect(runtime.listenCalls).toHaveLength(1);
		expect(runtime.listenCalls[0][1]).toBe('127.0.0.1');
		expect(runtime.httpListenCalls).toHaveLength(1);
		expect(runtime.tlsServers).toHaveLength(0);

		const response = await requestExample(runtime);
		expect(response.statusCode).toBe(200);
		expect(response.body).toBe('mock completion');
		expect(runtime.apiCalls).toBe(1);
	});

	it.each([
		['a foreign browser origin', { origin: 'https://attacker.example' }],
		['a different loopback port', { origin: 'http://127.0.0.1:4000' }],
		['an opaque browser origin', { origin: 'null' }],
		['cross-site Fetch Metadata without an Origin', { 'sec-fetch-site': 'cross-site' }],
		[
			'cross-site Fetch Metadata despite a matching Origin',
			{ origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'cross-site' },
		],
	])('rejects %s before parsing a loopback request body', async (_description, headers) => {
		const runtime = await loadExample(filename);
		const response = await requestExample(runtime, undefined, headers);

		expect(response.statusCode).toBe(403);
		expect(runtime.bodyParserCalls).toBe(0);
		expect(runtime.apiCalls).toBe(0);
	});

	it.each([
		['a tokenless local CLI request', {}],
		['a same-origin browser request', { origin: 'http://127.0.0.1:3000' }],
		[
			'a same-origin browser request with Fetch Metadata',
			{ origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-origin' },
		],
	])('preserves %s', async (_description, headers) => {
		const runtime = await loadExample(filename);
		const response = await requestExample(runtime, undefined, headers);

		expect(response.statusCode).toBe(200);
		expect(response.body).toBe('mock completion');
		expect(runtime.bodyParserCalls).toBe(1);
		expect(runtime.apiCalls).toBe(1);
	});

	it('accepts same-origin IPv6 loopback browser requests', async () => {
		const runtime = await loadExample(filename, { OPENAI_EXAMPLE_HOST: '::1' });
		const response = await requestExample(runtime, undefined, { origin: 'http://[::1]:3000' });

		expect(response.statusCode).toBe(200);
		expect(runtime.apiCalls).toBe(1);
	});

	it.each(['::1', 'localhost'])('permits the explicit loopback host %s without authentication', async (host) => {
		const runtime = await loadExample(filename, { OPENAI_EXAMPLE_HOST: host });

		expect(runtime.error).toBeUndefined();
		expect(runtime.listenCalls[0][1]).toBe(host === 'localhost' ? '127.0.0.1' : host);
		expect(runtime.httpListenCalls).toHaveLength(1);
		expect(runtime.tlsServers).toHaveLength(0);
		const response = await requestExample(runtime);
		expect(response.statusCode).toBe(200);
	});

	it.each([
		['missing remote opt-in', { OPENAI_EXAMPLE_HOST: '0.0.0.0', OPENAI_EXAMPLE_AUTH_TOKEN: strongToken }],
		['missing authentication token', { OPENAI_EXAMPLE_HOST: '0.0.0.0', OPENAI_EXAMPLE_ALLOW_REMOTE: 'true' }],
		[
			'weak authentication token',
			{
				OPENAI_EXAMPLE_HOST: '0.0.0.0',
				OPENAI_EXAMPLE_ALLOW_REMOTE: 'true',
				OPENAI_EXAMPLE_AUTH_TOKEN: 'short-secret',
			},
		],
		[
			'missing TLS certificate',
			{
				OPENAI_EXAMPLE_HOST: '0.0.0.0',
				OPENAI_EXAMPLE_ALLOW_REMOTE: 'true',
				OPENAI_EXAMPLE_AUTH_TOKEN: strongToken,
				OPENAI_EXAMPLE_TLS_KEY_FILE: privateKeyPath,
			},
		],
		[
			'missing TLS private key',
			{
				OPENAI_EXAMPLE_HOST: '0.0.0.0',
				OPENAI_EXAMPLE_ALLOW_REMOTE: 'true',
				OPENAI_EXAMPLE_AUTH_TOKEN: strongToken,
				OPENAI_EXAMPLE_TLS_CERT_FILE: certificatePath,
			},
		],
		[
			'unreadable TLS certificate',
			{ ...tlsEnvironment, OPENAI_EXAMPLE_TLS_CERT_FILE: 'missing-certificate.pem' },
		],
		[
			'unrecognized loopback-looking host',
			{ OPENAI_EXAMPLE_HOST: '127.0.0.2', OPENAI_EXAMPLE_AUTH_TOKEN: strongToken },
		],
	])('rejects %s before creating an OpenAI client', async (_description, environment) => {
		const runtime = await loadExample(filename, environment);

		expect(runtime.error).toBeDefined();
		expect(runtime.clientsCreated).toBe(0);
		expect(runtime.listenCalls).toHaveLength(0);
	});

	it('rejects missing and incorrect remote bearer tokens before parsing request bodies', async () => {
		const runtime = await loadExample(filename, tlsEnvironment);

		expect(runtime.error).toBeUndefined();
		expect(runtime.listenCalls[0][1]).toBe('0.0.0.0');
		expect(runtime.httpListenCalls).toHaveLength(0);
		expect(runtime.tlsServers).toHaveLength(1);

		const responses = await Promise.all(
			[undefined, `Bearer ${strongToken.slice(0, -1)}x`].map((authorization) => requestExample(runtime, authorization)),
		);
		for (const response of responses) {
			expect(response.statusCode).toBe(401);
			expect(response.headers['www-authenticate']).toBe('Bearer');
		}

		expect(runtime.bodyParserCalls).toBe(0);
		expect(runtime.apiCalls).toBe(0);
	});

	it('accepts the configured remote bearer token and preserves streaming', async () => {
		const runtime = await loadExample(filename, tlsEnvironment);

		expect(runtime.error).toBeUndefined();
		expect(runtime.httpListenCalls).toHaveLength(0);
		expect(runtime.tlsServers).toHaveLength(1);
		expect(runtime.tlsServers[0].options.cert).toEqual(Buffer.from('synthetic TLS certificate'));
		expect(runtime.tlsServers[0].options.key).toEqual(Buffer.from('synthetic TLS private key'));

		const response = await requestExample(runtime, `Bearer ${strongToken}`);

		expect(response.statusCode).toBe(200);
		expect(response.body).toBe('mock completion');
		expect(runtime.bodyParserCalls).toBe(1);
		expect(runtime.apiCalls).toBe(1);
	});

	it('keeps documented and browser clients on the bound numeric IPv4 loopback address', async () => {
		const sourceURL = new URL(`../../../examples/chat-completions/${filename}`, import.meta.url);
		const browserURL = new URL('../../../examples/chat-completions/stream-to-client-browser.ts', import.meta.url);
		const [source, browser] = await Promise.all([readFile(sourceURL, 'utf-8'), readFile(browserURL, 'utf-8')]);

		expect(source).toContain("fetch('http://127.0.0.1:3000'");
		expect(browser).toContain("fetch('http://127.0.0.1:3000'");
		expect(source).not.toContain("fetch('http://localhost:3000'");
		expect(browser).not.toContain("fetch('http://localhost:3000'");
	});
});
