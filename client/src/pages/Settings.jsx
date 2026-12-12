import { useState, useEffect } from 'react';
import api from '../services/api.js';

const Num = ({ label, value, onChange, min = 0, max = 999, hint }) => (
  <div><label>{label}</label><input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />{hint && <div className="hint">{hint}</div>}</div>
);

/* System Administrator: exam types, assignment rules, notifications, security policy */
export default function Settings({ can, notify }) {
  const [cfg, setCfg] = useState(null);
  const [tab, setTab] = useState('types');
  const [newType, setNewType] = useState('');
  const [tg, setTg] = useState(null);
  const [tgForm, setTgForm] = useState({ botToken: '', chatId: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('/api/config').then(setCfg).catch((e) => notify(e.message, 'err')); }, []); // eslint-disable-line
  useEffect(() => { if (tab === 'notifications' && can('notif.config')) api('/api/telegram/settings').then((s) => { setTg(s); setTgForm({ botToken: '', chatId: s.chatId || '' }); }).catch(() => {}); }, [tab]); // eslint-disable-line

  const save = async (section) => {
    setBusy(true);
    try { const out = await api('/api/config', { method: 'PUT', body: JSON.stringify({ [section]: cfg[section] }) }); setCfg(out); notify('Settings saved'); }
    catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  };
  const set = (section, key, v) => setCfg({ ...cfg, [section]: { ...cfg[section], [key]: v } });
  const tabs = [['types', 'Examination types', 'config.manage'], ['rules', 'Assignment rules', 'config.manage'], ['notifications', 'Notifications', 'notif.config'], ['security', 'Security', 'security.manage']].filter((t) => can(t[2]));
  useEffect(() => { if (tabs.length && !tabs.some((t) => t[0] === tab)) setTab(tabs[0][0]); }, [cfg]); // eslint-disable-line

  if (!cfg) return <div className="page-loading"><div className="spinner" /></div>;
  const a = cfg.assignment, n = cfg.notifications, s = cfg.security;

  return (
    <div>
      <div className="page-head"><div><div className="page-title">System Configuration</div><div className="page-sub">Examination types, assignment rules, notification settings and security policy</div></div></div>
      <div className="tabs">{tabs.map(([id, label]) => <button key={id} className={'tab' + (tab === id ? ' active' : '')} onClick={() => setTab(id)}>{label}</button>)}</div>

      {tab === 'types' && (
        <div className="card"><h3>Examination types</h3>
          <p className="hint" style={{ marginTop: 0 }}>These types appear when exams are created or imported (Midterm = "Mid", Final, Supplementary ...). Each type gets its own invigilation plan per department.</p>
          <div className="row" style={{ marginBottom: 12 }}>{cfg.examTypes.map((t) => (
            <span className="ev-chip" key={t}><span className="ev-open" style={{ cursor: 'default' }}>{t}</span>
              <button className="ev-x" title="Remove" onClick={() => setCfg({ ...cfg, examTypes: cfg.examTypes.filter((x) => x !== t) })}>×</button></span>))}</div>
          <div className="row"><input type="text" style={{ width: 220 }} placeholder="New type, e.g. Makeup" value={newType} onChange={(e) => setNewType(e.target.value)} />
            <button className="btn" onClick={() => { const v = newType.trim(); if (v && !cfg.examTypes.includes(v)) setCfg({ ...cfg, examTypes: [...cfg.examTypes, v] }); setNewType(''); }}>Add type</button>
            <button className="btn primary" disabled={busy} onClick={() => save('examTypes')}>Save</button></div>
        </div>
      )}

      {tab === 'rules' && (
        <div className="card"><h3>Invigilator assignment rules</h3>
          <div className="fgrid">
            <Num label="Default maximum exam sessions per staff" value={a.defaultMaxLoad} min={1} max={30} onChange={(v) => set('assignment', 'defaultMaxLoad', v)} hint="Used by automatic assignment when a staff member has no personal limit." />
            <Num label="Maximum duties per day" value={a.maxDutiesPerDay} min={1} max={10} onChange={(v) => set('assignment', 'maxDutiesPerDay', v)} />
            <Num label="Minimum rest between two duties (minutes)" value={a.minGapMinutes} min={0} max={600} onChange={(v) => set('assignment', 'minGapMinutes', v)} hint="0 = back-to-back duties allowed." />
            <div style={{ alignSelf: 'end' }}><label className="check"><input type="checkbox" checked={a.requireApproval} onChange={(e) => set('assignment', 'requireApproval', e.target.checked)} /> Plans must be approved by the Department Head before publishing</label></div>
          </div>
          <div className="mfoot"><button className="btn primary" disabled={busy} onClick={() => save('assignment')}>Save rules</button></div>
        </div>
      )}

      {tab === 'notifications' && (
        <>
          <div className="card"><h3>Notification channels and events</h3>
            <div className="stack" style={{ gap: 10 }}>
              <label className="check"><input type="checkbox" checked={n.email} onChange={(e) => set('notifications', 'email', e.target.checked)} /> Send e-mails (needs the SMTP_* variables on the server)</label>
              <label className="check"><input type="checkbox" checked={n.telegram} onChange={(e) => set('notifications', 'telegram', e.target.checked)} /> Send Telegram messages</label>
              <hr style={{ border: 0, borderTop: '1px solid var(--line)' }} />
              {[['published', 'Tell invigilators when a plan is published'], ['decisions', 'Tell the coordinator when a plan is approved / rejected'], ['requests', 'Alert the department on "cannot attend" requests'], ['reminders', 'Daily reminders and the daily brief']].map(([k, l]) => (
                <label className="check" key={k}><input type="checkbox" checked={n.events[k]} onChange={(e) => setCfg({ ...cfg, notifications: { ...n, events: { ...n.events, [k]: e.target.checked } } })} /> {l}</label>))}
            </div>
            <div className="mfoot"><button className="btn primary" disabled={busy} onClick={() => save('notifications')}>Save notification settings</button></div>
          </div>
          <div className="card"><h3>Telegram bot</h3>
            <div className="fgrid">
              <div><label>Bot token</label><input type="password" value={tgForm.botToken} placeholder={tg && tg.botTokenMasked ? tg.botTokenMasked + ' (saved)' : '123456:ABC...'} onChange={(e) => setTgForm({ ...tgForm, botToken: e.target.value })} /></div>
              <div><label>Group chat id</label><input type="text" value={tgForm.chatId} placeholder="-100123456789" onChange={(e) => setTgForm({ ...tgForm, chatId: e.target.value })} /></div>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn primary" onClick={async () => { try { await api('/api/telegram/settings', { method: 'PUT', body: JSON.stringify({ botToken: tgForm.botToken || undefined, chatId: tgForm.chatId }) }); notify('Telegram settings saved'); } catch (e) { notify(e.message, 'err'); } }}>Save Telegram</button>
              <button className="btn telegram" onClick={async () => { try { await api('/api/telegram/test', { method: 'POST' }); notify('Test message sent'); } catch (e) { notify(e.message, 'err'); } }}>Send test message</button>
              {tg && <span className={'badge ' + (tg.configured ? 'accepted' : 'assigned')}>{tg.configured ? 'Connected' : 'Not configured'}</span>}
            </div>
            <p className="hint">Create a bot with @BotFather, add it to the department group, and read the chat id from https://api.telegram.org/bot&lt;TOKEN&gt;/getUpdates.</p>
          </div>
        </>
      )}

      {tab === 'security' && (
        <div className="card"><h3>Authentication and password policy</h3>
          <div className="fgrid">
            <Num label="Minimum password length" value={s.minPasswordLength} min={6} max={64} onChange={(v) => set('security', 'minPasswordLength', v)} hint="Applies to new and changed passwords." />
            <Num label="Failed logins before the account is locked" value={s.lockAfterFails} min={3} max={20} onChange={(v) => set('security', 'lockAfterFails', v)} />
            <Num label="Lock duration (minutes)" value={s.lockMinutes} min={1} max={1440} onChange={(v) => set('security', 'lockMinutes', v)} />
            <Num label="Session length (days)" value={s.sessionDays} min={1} max={90} onChange={(v) => set('security', 'sessionDays', v)} hint="Applies to the next login." />
          </div>
          <div className="mfoot"><button className="btn primary" disabled={busy} onClick={() => save('security')}>Save security settings</button></div>
        </div>
      )}
    </div>
  );
}
