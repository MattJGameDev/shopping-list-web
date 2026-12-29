import { html, useState } from './vendor/preact-htm.js';
import { detachDraft } from './recipes.js';
import { findCode } from './sync.js';
import { Dialog, LinkButton } from './ui.js';

const STATUS = {
  checking: 'Checking for changes…',
  ok: 'Everything is up to date.',
  waiting: "Waiting for a signal. You can carry on, and your changes will be sent when it's back.",
  update: 'This app needs updating to keep sharing. Close it fully, then open it again.',
  full: "The shared list has got too big to send. Delete some old recipes to carry on sharing.",
};

async function invite(code, say) {
  const text = `Share my shopping list: open Shopping List, tap the people icon, then “Join a list”, and paste this in.\n\n${code}`;
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return; // they changed their mind
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    say('Invite copied, ready to paste into a message');
  } catch {
    say("Couldn't copy it. You can select the code and copy it instead");
  }
}

export function Sharing({ store, sync, say, onClose }) {
  const [step, setStep] = useState(null); // 'join', 'leave' or 'end'
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const shared = store.state.sync;
  const code = findCode(text);

  const attempt = async work => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch {
      setProblem("That didn't work. Check you've got a signal, then try again.");
    }
    setBusy(false);
  };
  const join = () => attempt(async () => {
    const wrong = await sync.join(code);
    if (wrong === 'missing') setProblem("There's no shared list with that code. It may have been ended. Ask for a new one.");
    else if (wrong) setProblem(STATUS.update);
    else { detachDraft(); onClose(); say("You're now sharing. Changes will show up on both phones"); }
  });
  const paste = async () => {
    try { setText(await navigator.clipboard.readText()); setProblem(null); } catch { /* not allowed: they can still paste by hand */ }
  };
  const back = html`<${LinkButton} disabled=${busy} onClick=${() => { setStep(null); setProblem(null); }}>Back<//>`;
  const trouble = html`${busy && html`<p role="status" class="small soft">One moment…</p>`}
    ${problem && html`<p role="alert" class="small">${problem}</p>`}`;

  if (!shared && step === 'join') {
    return html`
      <${Dialog} key="join" title="Join a list" onClose=${onClose} buttons=${html`${back}
        <${LinkButton} disabled=${!code || busy} onClick=${join}>Join<//>`}>
        <p class="small">Paste the invite you were sent. What's already on this phone will be added to the shared list.</p>
        <button type="button" class="button outline" onClick=${paste}>Paste</button>
        <textarea rows="3" aria-label="Invite code" placeholder="Or paste it here" value=${text}
          onInput=${e => { setText(e.target.value); setProblem(null); }}></textarea>
        ${text.trim() && !code && html`<p class="small">That doesn't have a whole invite code in it. Try copying it again.</p>`}
        ${trouble}
      <//>`;
  }
  if (!shared) {
    return html`
      <${Dialog} key="start" title="Share with someone" onClose=${onClose} buttons=${html`
        <${LinkButton} onClick=${onClose}>Close<//>`}>
        <p>Use the same shopping list, recipes and expiry dates on more than one phone. When one of you changes something, it changes for everyone.</p>
        <p class="small soft">Shared lists are kept online, scrambled so only phones with the invite code can read them.</p>
        <button type="button" class="button main" disabled=${busy} onClick=${() => attempt(() => sync.create())}>Share my list</button>
        <button type="button" class="button outline" disabled=${busy} onClick=${() => setStep('join')}>Join a list</button>
        ${trouble}
      <//>`;
  }
  if (step === 'leave' || step === 'end') {
    const end = step === 'end';
    return html`
      <${Dialog} key=${step} title=${end ? 'End sharing for everyone?' : 'Stop sharing on this phone?'} onClose=${onClose} buttons=${html`${back}
        <${LinkButton} disabled=${busy} onClick=${() => attempt(async () => {
          await (end ? sync.end() : sync.leave());
          onClose();
          say('Sharing stopped. This phone still has everything');
        })}>${end ? 'End for everyone' : 'Stop sharing'}<//>`}>
        <p>${end ? 'The invite code will stop working and the online copy will be deleted. Every phone keeps its own copy of everything, but they won\'t match any more.'
          : 'You\'ll keep a copy of everything, but changes won\'t be shared any more. The others can carry on.'}</p>
        ${trouble}
      <//>`;
  }
  return html`
    <${Dialog} key="shared" title="You're sharing" onClose=${onClose} buttons=${html`<${LinkButton} onClick=${onClose}>Done<//>`}>
      <p role="status">${STATUS[sync.status] ?? STATUS.waiting}</p>
      <div><p class="small soft">Invite code</p><p class="code">${shared.code}</p></div>
      <p class="small soft">Only give it to people you trust: anyone with it can see and change everything.</p>
      <button type="button" class="button main" onClick=${() => invite(shared.code, say)}>Send invite</button>
      <${LinkButton} onClick=${() => setStep('leave')}>Stop sharing on this phone<//>
      <${LinkButton} onClick=${() => setStep('end')}>End sharing for everyone<//>
    <//>`;
}
