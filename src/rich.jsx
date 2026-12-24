// Gestalter Studio Docs: turns lesson text into headings, lists, code boxes, practice boxes and editors.
//   ## heading   - list   1. list   `code`   **bold**   [words](https://link)
//   ```html file.html … ```        a code box with Copy
//   :::practice … :::              the orange practice box
//   :::try … ```html ```css ```js … :::     a "Try it here" editor
//   :::try … ```python … :::                the same editor, running Python
import { useState } from 'react'
import { useDraft } from './ui'

function inline(text) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'])/).map((part, i) => {
    if (i % 2 === 0) return part
    if (part[0] === '`') return <code key={i}>{part.slice(1, -1)}</code>
    if (part[0] === '*') return <b key={i}>{inline(part.slice(2, -2))}</b>
    const [, words, url] = part.match(/^\[([^\]]+)\]\((.+)\)$/) ?? [null, part, part]
    return <a className="lk" key={i} href={url} target="_blank" rel="noreferrer">{words}</a>
  })
}

export function parse(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n')
  const blocks = []
  let i = 0
  const fence = () => {
    const [lang = '', name = ''] = lines[i].slice(3).trim().split(/\s+/)
    const code = []
    for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i])
    i++
    return { type: 'code', lang, name, code: code.join('\n') }
  }
  while (i < lines.length) {
    const line = lines[i]
    if (line.startsWith('```')) blocks.push(fence())
    else if (/^:::(practice|try)\s*$/.test(line)) {
      const type = line.slice(3).trim(), inside = []
      let code = false
      for (i++; i < lines.length && (code || lines[i].trim() !== ':::'); i++) {
        if (lines[i].startsWith('```')) code = !code
        inside.push(lines[i])
      }
      i++
      blocks.push({ type, blocks: parse(inside.join('\n')) })
    } else if (/^#{2,3} /.test(line)) { blocks.push({ type: line.startsWith('###') ? 'h3' : 'h2', text: line.replace(/^#+ /, '') }); i++ }
    else if (/^(- |\d+\. )/.test(line)) {
      const ordered = /^\d/.test(line), items = []
      while (i < lines.length && (ordered ? /^\d+\. / : /^- /).test(lines[i])) items.push(lines[i++].replace(/^(- |\d+\. )/, ''))
      blocks.push({ type: ordered ? 'ol' : 'ul', items })
    } else if (!line.trim()) i++
    else {
      const para = [line]
      for (i++; i < lines.length && lines[i].trim() && !/^(```|:::|#{2,3} |- |\d+\. )/.test(lines[i]); i++) para.push(lines[i])
      blocks.push({ type: 'p', text: para.join('\n') })
    }
  }
  return blocks
}

const LANG = { html: 'HTML', css: 'CSS', js: 'JavaScript', bash: 'Terminal', python: 'Python' }

function Code({ lang, name, code }) {
  const [copied, setCopied] = useState(false)
  const copy = () => navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })
  return (
    <div className="codebox">
      <div className="codebar"><span>{name || LANG[lang] || 'Code'}</span><button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button></div>
      <pre tabIndex={0}><code>{code}</code></pre>
    </div>
  )
}

// the frame has no access to the site: it cannot read the login or anything else
// a "#section" link must scroll inside the frame, not open the site there
const jumps = `<script>addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); const t = document.getElementById(a.getAttribute('href').slice(1)); if (t) t.scrollIntoView() })<\/script>`
const page = ({ html = '', css = '', js = '' }) =>
  `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style>${jumps}${html}<script>${js.replace(/<\/script/gi, '<\\/script')}<\/script>`

// Python runs inside the same closed frame, using Pyodide (Python built for the browser)
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/'
const RUNNER = `
import builtins, sys, time, traceback, js

def run(source):
    deadline = [time.monotonic() + 5]

    def ask(prompt=''):
        print(prompt, end='', flush=True)
        value = js.window.prompt(str(prompt))
        if not isinstance(value, str):
            raise KeyboardInterrupt('input was cancelled')
        print(value)
        deadline[0] = time.monotonic() + 5
        return value

    def watch(frame, event, arg):
        if frame.f_code.co_filename != 'main.py':
            return None
        if time.monotonic() > deadline[0]:
            raise TimeoutError('stopped after 5 seconds. Is there a loop that never ends?')
        return watch

    builtins.input = ask
    try:
        program = compile(source, 'main.py', 'exec')
        sys.settrace(watch)
        exec(program, {'__name__': '__main__'})
    except SystemExit:
        pass
    except BaseException as error:
        sys.settrace(None)
        sys.stdout.flush()
        own = [f for f in traceback.extract_tb(error.__traceback__) if f.filename == 'main.py']
        if own:
            print('Traceback (most recent call last):', file=sys.stderr)
            print(''.join(traceback.format_list(own)), end='', file=sys.stderr)
        print(''.join(traceback.format_exception_only(error)), end='', file=sys.stderr)
    finally:
        sys.settrace(None)
        sys.stdout.flush()
        sys.stderr.flush()
`
const safe = (value) => JSON.stringify(value).replace(/</g, '\\u003c')
const pyPage = (source) =>
  `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;padding:12px;background:#fff;color:#1d2233}pre{margin:0;white-space:pre-wrap;overflow-wrap:break-word;font:13.5px/1.6 ui-monospace,Menlo,Consolas,monospace}.note{color:#6b7080}.bad{color:#b3261e}</style>
<pre id="out" aria-live="polite"><span class="note">Loading Python. The first run takes a little while.</span></pre>
<script>
const out = document.getElementById('out')
const writer = (name) => {
  const decoder = new TextDecoder()
  return { write(bytes) {
    const piece = document.createElement('span')
    piece.className = name
    piece.textContent = decoder.decode(bytes, { stream: true })
    out.appendChild(piece)
    return bytes.length
  } }
}
const failed = () => { out.textContent = 'Python could not load. Check your internet connection and press Run again.' }
async function start() {
  try {
    const py = await loadPyodide({ indexURL: ${safe(PYODIDE)} })
    out.textContent = ''
    py.setStdout(writer(''))
    py.setStderr(writer('bad'))
    py.runPython(${safe(RUNNER)})
    const run = py.globals.get('run')
    run(${safe(source)})
    if (!out.textContent) out.innerHTML = '<span class="note">The program finished without printing anything.</span>'
  } catch (error) { failed() }
}
<\/script>
<script src="${PYODIDE}pyodide.js" onload="start()" onerror="failed()"><\/script>`
const idle = `<!DOCTYPE html><meta charset="utf-8"><body style="margin:0;padding:12px;background:#fff;color:#6b7080;font:14px system-ui,sans-serif">Press Run to see the output.`

// Enter keeps the indentation of the line above, one step more after a colon
function keepIndent(e, set) {
  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
  const box = e.currentTarget, before = box.value.slice(0, box.selectionStart)
  const line = before.slice(before.lastIndexOf('\n') + 1)
  const space = line.match(/^ */)[0] + (line.trimEnd().endsWith(':') ? '    ' : '')
  if (!space) return
  e.preventDefault()
  const at = box.selectionStart + 1 + space.length
  set(before + '\n' + space + box.value.slice(box.selectionEnd))
  requestAnimationFrame(() => box.setSelectionRange(at, at))
}

function Try({ blocks, id }) {
  const start = Object.fromEntries(blocks.filter((b) => b.type === 'code').map((b) => [b.lang, b.code]))
  const [code, setCode, clear] = useDraft(`try:${id}`, start)
  const python = 'python' in start
  // Python is a large download, so it loads only when the student presses Run
  const [shown, setShown] = useState(() => ({ doc: python ? idle : page(code), run: 0 }))
  const run = (next) => setShown((s) => ({ doc: python ? pyPage(next.python ?? '') : page(next), run: s.run + 1 }))
  return (
    <div className="tryit">
      <div className="trybar"><h3>Try it here</h3>
        <span><button type="button" className="lk" onClick={() => { clear(start); if (python) setShown((s) => ({ doc: idle, run: s.run + 1 })); else run(start) }}>Reset</button>
          <button type="button" className="btn" onClick={() => run(code)}>Run</button></span></div>
      {blocks.filter((b) => b.type !== 'code').map((b, i) => <Block key={i} b={b} />)}
      <div className="trygrid">
        <div>
          {Object.keys(start).map((lang) => (
            <label key={lang}>{LANG[lang]}
              <textarea value={code[lang] ?? ''} spellCheck={false} autoCapitalize="off" autoCorrect="off"
                rows={Math.min(14, start[lang].split('\n').length + 1)} onChange={(e) => setCode({ ...code, [lang]: e.target.value })}
                onKeyDown={lang === 'python' ? (e) => keepIndent(e, (value) => setCode({ ...code, [lang]: value })) : undefined} />
            </label>
          ))}
        </div>
        <label>Result<iframe key={shown.run} title="Result of your code" sandbox="allow-scripts allow-forms allow-modals" src="/runner.html"
          onLoad={(e) => e.currentTarget.contentWindow.postMessage(shown.doc, '*')} /></label>
      </div>
    </div>
  )
}

function Block({ b, id }) {
  if (b.type === 'code') return <Code {...b} />
  if (b.type === 'try') return <Try blocks={b.blocks} id={id} />
  if (b.type === 'practice') return <div className="practice"><h2>Practice</h2>{b.blocks.map((x, i) => <Block key={i} b={x} />)}</div>
  if (b.type === 'h2') return <h2>{inline(b.text)}</h2>
  if (b.type === 'h3') return <h3>{inline(b.text)}</h3>
  if (b.type === 'ul' || b.type === 'ol') return <b.type>{b.items.map((x, i) => <li key={i}>{inline(x)}</li>)}</b.type>
  return <p>{inline(b.text)}</p>
}

export function Rich({ text, id }) {
  return <div className="rich">{parse(text).map((b, i) => <Block key={i} b={b} id={`${id}:${i}`} />)}</div>
}