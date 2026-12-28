/* The team's page (/team#link): one teammate types their own numbers of a day, nothing else can be seen here. The link
   stands after the #, so it is never written into a server log. Server: server.py team_day. */
(() => {
  const $ = (id) => document.getElementById(id);
  const KEPT = 'givelife-team-link';
  const form = $('numbers'),
    say = $('say'),
    save = $('save');
  const inputs = [...form.querySelectorAll('input')];
  let link = location.hash.slice(1);
  try {
    if (link) localStorage.setItem(KEPT, link);
    else link = localStorage.getItem(KEPT) || '';
  } catch {
    /* a phone that keeps nothing: the link itself still works */
  }
  let data = null,
    day = '',
    touched = false,
    busy = false;

  const shift = (iso, n) =>
    new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const long = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  async function ask(body) {
    let response;
    try {
      response = await fetch('/team-day', {
        method: body ? 'POST' : 'GET',
        headers: { 'X-Team-Link': encodeURIComponent(link), 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error(
        body ? 'Not saved. Check your internet and tap Save again.' : 'No internet. Try again.',
      );
    }
    const answer = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(answer.error || 'Not working right now. Try again in a minute.');
    return answer;
  }

  const number = (name) => Number(form.elements[name].value) || 0;
  function count() {
    const rest = number('messaged') - number('answered') - number('left_seen');
    $('rest').textContent = Math.max(0, rest);
    say.textContent = rest < 0 ? 'Answered and Left on seen are more than Messaged.' : '';
    return rest >= 0;
  }

  function show() {
    const back = Math.round((Date.parse(data.today) - Date.parse(day)) / 86400000);
    $('day').textContent = ['Today', 'Yesterday'][back] || `${back} days ago`;
    $('date').textContent = long.format(new Date(day + 'T00:00:00Z'));
    $('name').textContent = data.name;
    $('newer').disabled = !back;
    $('older').disabled = back >= 7;
    const row = data.days[day];
    inputs.forEach((i) => (i.value = row ? row[i.name] : ''));
    form.hidden = false;
    touched = false;
    count();
    save.textContent = row ? '✓ Saved' : 'Save';
  }

  async function load() {
    try {
      data = await ask();
      if (!day || day > data.today || !data.days) day = data.today;
      show();
    } catch (e) {
      if (!data) $('day').textContent = 'My numbers';
      say.textContent = e.message;
    }
  }

  async function store() {
    if (busy || !count()) return false;
    busy = true;
    save.textContent = 'Saving…';
    const entry = Object.fromEntries(inputs.map((i) => [i.name, i.value]));
    let ok = false;
    try {
      data = await ask({ day, entry });
      touched = false;
      ok = true;
    } catch (e) {
      say.textContent = e.message;
    }
    save.textContent = ok ? '✓ Saved' : 'Save';
    busy = false;
    return ok;
  }

  /* another day: what is typed is saved first */
  const go = (n) => async () => {
    if (busy || (touched && !(await store()))) return;
    day = shift(day, n);
    show();
  };
  $('older').addEventListener('click', go(-1));
  $('newer').addEventListener('click', go(1));

  for (const input of inputs) {
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.placeholder = '0';
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '').slice(0, 4);
      touched = true;
      save.textContent = 'Save';
      count();
    });
    input.addEventListener('keydown', (e) => {
      const next = inputs[inputs.indexOf(input) + 1];
      if (e.key !== 'Enter' || !next) return;
      e.preventDefault();
      next.focus();
    });
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await store()) document.activeElement?.blur();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !touched && !busy) load(); // a new day may have begun
  });
  load();
})();
