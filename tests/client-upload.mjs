import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
const dir = mkdtempSync(join(tmpdir(), 'jia-upload-client-'));
try {
  for (const name of ['intake-request', 'upload']) {
    const source = readFileSync(`lib/client/${name}.ts`, 'utf8');
    const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText.replace('"./intake-request"', '"./intake-request.mjs"');
    writeFileSync(join(dir, `${name}.mjs`), output);
  }
  const { uploadFile } = await import(pathToFileURL(join(dir, 'upload.mjs')));
  const { readIntakeResponse, intakeRequest } = await import(pathToFileURL(join(dir, 'intake-request.mjs')));
  const instances = [];
  class XHR {
    constructor() { instances.push(this); this.upload = {}; }
    open(method, url) { assert.equal(method, 'POST'); assert.equal(url, '/api/intake/upload'); }
    send(body) { this.body = body; }
    abort() { this.onabort(); }
  }
  globalThis.XMLHttpRequest = XHR;
  const file = new File(['%PDF-1.4\ntest'], 'resume.pdf');
  await assert.rejects(uploadFile(new File([], 'empty.docx'), 'parse'), /空/);
  await assert.rejects(uploadFile(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.pdf'), 'attachment'), /10 MB/);
  await assert.rejects(uploadFile(file, 'parse'), /自动填表只支持 DOCX/);
  await assert.rejects(uploadFile(new File(['x'], 'resume.doc'), 'attachment'), /旧版 DOC/);
  for (const event of ['onerror', 'ontimeout']) {
    const pending = uploadFile(file, 'attachment');
    assert.equal(instances.at(-1).timeout, 120000);
    instances.at(-1)[event]();
    await assert.rejects(pending, event === 'onerror' ? /网络连接中断/ : /超时/);
  }
  const controller = new AbortController();
  const pending = uploadFile(file, 'attachment', { signal: controller.signal }); controller.abort();
  await assert.rejects(pending, /已取消/);
  let progress = -1;
  const success = uploadFile(file, 'attachment', { onProgress: value => progress = value });
  instances.at(-1).upload.onprogress({ lengthComputable: true, loaded: 5, total: 10 }); assert.equal(progress, 50);
  instances.at(-1).status = 200; instances.at(-1).responseText = JSON.stringify({ file: { id: 'test-id', name: 'resume.pdf' } }); instances.at(-1).onload();
  assert.equal((await success).file.id, 'test-id');
  for (const [status, expected] of [[401, /登录已过期/], [413, /服务器的上传限制/], [504, /服务暂时不可用/], [200, /有效结果/]]) assert.throws(() => readIntakeResponse(status, '<html>proxy error</html>'), expected);
  globalThis.fetch = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))));
  await assert.rejects(intakeRequest('/api/intake', {}, 10), /请求超时/);
  console.log('PASS client upload: validation, progress, cancellation, timeout, retry, session expiry and non-JSON proxy errors');
} finally { rmSync(dir, { recursive: true, force: true }); }
