/* ==========================================================================
   Длинные нарды — вся логика игры.
   Модули: Engine (правила), Bot (ИИ), Store (localStorage),
           Sound (звук), UI (доска и панель), Game (ход партии).
   Без библиотек и ES-модулей, чтобы работать прямо из file://.
   ========================================================================== */

/* ---------- Настройки (можно менять) ------------------------------------- */
const CONFIG = {
  BOT_COUNT: 1000,        // сколько разных соперников
  BOT_MIN_STRENGTH: 30,   // сила самого слабого бота, %
  BOT_MAX_STRENGTH: 90,   // сила самого сильного бота, %
  BOT_MAX_MISTAKE: 0.9,   // как часто самый слабый бот ходит неточно
  BOT_STEP_MS: 750        // пауза между ходами бота, мс
};

/* ---------- Roster: 1000 соперников ------------------------------------- */
/* Генератор с постоянным «зерном»: у каждого бота имя, лицо и сила
   одни и те же при каждом запуске. */
const Roster = (() => {
  let seed = 2026;
  const rnd = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = list => list[Math.floor(rnd() * list.length)];
  const words = text => text.split(' ');

  const NAMES = {
    az: {
      m: words('Эльчин Рашад Орхан Тогрул Вугар Фуад Кямран Эльнур Анар Ильгар Рамиль Самир Эмин Турал Парвиз Намик Заур Фарид Руфат Эльшан Ровшан Адиль Джавид Шахин Мурад'),
      f: words('Айсель Нигяр Гюнель Севиндж Лейла Айгюн Нармин Фидан Айтен Ульвия'),
      last: words('Алиев Мамедов Гасанов Гусейнов Ахмедов Исмаилов Керимов Аббасов Рзаев Бабаев Сулейманов Джафаров Велиев Гулиев Садыгов Мехтиев Насибов Оруджев Эфендиев Халилов')
    },
    ru: {
      m: words('Сергей Дмитрий Алексей Николай Игорь Андрей Павел Михаил Иван Владимир Олег Роман Артур Денис Максим Антон Виктор Юрий Константин Евгений Кирилл Борис Григорий Степан Фёдор'),
      f: words('Ольга Елена Марина Анна Татьяна Ирина Наталья Светлана Юлия Ксения'),
      last: words('Иванов Петров Смирнов Кузнецов Соколов Попов Лебедев Козлов Новиков Морозов Волков Соловьёв Васильев Зайцев Павлов Семёнов Голубев Виноградов Богданов Воробьёв')
    }
  };

  const LOOK = {
    bg: ['#2f5d62', '#6b3b5a', '#8a5a2b', '#34436b', '#4f6b3a', '#7a3f3f', '#3f5f7a', '#5a4a82', '#56616b', '#8a3f66', '#2f6b6b', '#465a9a'],
    skin: ['#f7d3b8', '#f0c4a0', '#d49a70', '#c58a62'],
    hair: ['#161010', '#241a14', '#3a2a1e', '#6a4326', '#a86a34', '#c9994f', '#9a96a4', '#d8d5de'],
    shirt: ['#3a4a6b', '#22202c', '#2f4f3f', '#6b2f2f', '#2b2b3a', '#33415c', '#4a3b52', '#2d5a54', '#5b3a2a', '#7a2f8f', '#c0485f', '#2f3f6f']
  };

  const bots = [], usedNames = new Set(), usedLooks = new Set();
  while (bots.length < CONFIG.BOT_COUNT) {
    const origin = rnd() < 0.5 ? 'az' : 'ru';
    const female = rnd() < 0.25;
    const first = pick(NAMES[origin][female ? 'f' : 'm']);
    const last = pick(NAMES[origin].last) + (female ? 'а' : '');
    const name = first + ' ' + last[0] + '.';
    const full = first + ' ' + last;
    if (usedNames.has(full)) continue;

    const look = {
      female,
      bg: pick(LOOK.bg), skin: pick(LOOK.skin), hair: pick(LOOK.hair), shirt: pick(LOOK.shirt),
      style: pick(female ? ['long', 'long', 'bun'] : ['short', 'side', 'curly', 'bald']),
      beard: female ? '' : pick(['', '', 'mustache', 'full']),
      glasses: rnd() < 0.22,
      hat: !female && rnd() < 0.15 ? pick(['#4a4660', '#3a3a3a', '#5b4636', '#2f3f5f']) : ''
    };
    const key = Object.values(look).join();
    if (usedLooks.has(key)) continue;
    usedNames.add(full);
    usedLooks.add(key);

    const strength = CONFIG.BOT_MIN_STRENGTH +
      Math.floor(rnd() * (CONFIG.BOT_MAX_STRENGTH - CONFIG.BOT_MIN_STRENGTH + 1));
    bots.push({ name, full, strength, look });
  }

  const level = strength => (strength < 50 ? 'Слабый' : strength < 70 ? 'Средний' : 'Сильный');

  const HAIR_PATHS = {
    short: 'M26 42C20 10 80 10 74 42c-3-12-9-17-12-17-9 6-26 7-30 2-3 3-5 7-6 15z',
    side: 'M25 44C18 8 74 6 76 34l-2 10c-2-10-4-14-9-17-12 8-28 2-35-2-3 4-4 10-5 19z',
    bald: 'M26 48q-4-18 6-26-3 12-1 18zM74 48q4-18-6-26 3 12 1 18z',
    curly: 'M25 44a9 9 0 0 1 3-16 10 10 0 0 1 11-12 11 11 0 0 1 21-1 10 10 0 0 1 13 11 9 9 0 0 1 2 18c-2-8-5-14-9-16-10 5-24 5-33 0-4 3-6 8-8 16z',
    long: 'M27 42C24 12 76 12 73 42c-8-4-15-11-18-17-6 9-17 15-28 17z',
    bun: 'M27 42C24 10 76 10 73 42c-6-14-14-19-23-19s-17 5-23 19z'
  };

  /* Портрет бота — SVG, нарисованный из его черт. */
  function avatar({ female, bg, skin, hair, shirt, style, beard, glasses, hat }) {
    const p = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/>`];
    if (style === 'long') p.push(`<path d="M22 46C20 4 80 4 78 46l5 38H17z" fill="${hair}"/>`);
    if (style === 'bun') p.push(`<circle cx="50" cy="12" r="12" fill="${hair}"/>`);
    p.push(`<path d="M10 100c2-22 18-28 40-28s38 6 40 28z" fill="${shirt}"/><path d="M42 58h16v18q-8 9-16 0z" fill="${skin}"/>`);
    if (!female) p.push('<path d="M40 75l10 9 10-9 5 5-10 9-5-4-5 4-10-9z" fill="#f2f0f6"/>');
    p.push(`<circle cx="27" cy="47" r="6" fill="${skin}"/><circle cx="73" cy="47" r="6" fill="${skin}"/><path d="M27 42c0-32 46-32 46 0 0 22-10 33-23 33S27 64 27 42z" fill="${skin}"/>`);
    p.push(`<path d="${HAIR_PATHS[style]}" fill="${hair}"/>`);
    p.push(`<path d="M35 39q6-4 11 0M54 39q5-4 11 0" fill="none" stroke="${hair}" stroke-width="${female ? 1.8 : 3}" stroke-linecap="round"/>`);
    p.push('<g fill="#2a1a12"><circle cx="41" cy="46" r="2.6"/><circle cx="59" cy="46" r="2.6"/></g><path d="M50 47l-3 10q3 2 6 0" fill="none" stroke="#8a4a30" stroke-width="1.6" opacity=".6"/>');
    if (beard === 'full') p.push(`<path d="M29 52c2 28 40 28 42 0-4 8-8 8-12 7q-9-5-18 0c-4 1-8 1-12-7z" fill="${hair}"/>`);
    p.push(`<path d="M42 63q8 6 16 0" fill="none" stroke="${female ? '#c4405a' : '#8a2f2a'}" stroke-width="${female ? 3.4 : 2.4}" stroke-linecap="round"/>`);
    if (beard) p.push(`<path d="M50 58c-4-3-11-1-14 5 6 2 10 0 14-2 4 2 8 4 14 2-3-6-10-8-14-5z" fill="${hair}"/>`);
    if (glasses) p.push('<g fill="none" stroke="#1d1830" stroke-width="2.2"><rect x="33" y="40" width="15" height="12" rx="4"/><rect x="52" y="40" width="15" height="12" rx="4"/><path d="M48 44h4M33 44l-6-2M67 44l6-2"/></g>');
    if (hat) p.push(`<path d="M23 33C20 6 80 6 77 33q-27-12-54 0z" fill="${hat}"/><path d="M26 33q24-12 48 0v4q-24-9-48 0z" fill="#111" opacity=".55"/>`);
    p.push('</svg>');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.join(''));
  }

  return { bots, avatar, level };
})();

/* ---------- Engine: чистые правила, без DOM ------------------------------ */
/* Позиция каждой стороны хранится в ЕЁ собственных координатах:
   r = 0 — «голова», r = 18..23 — дом. Абсолютный пункт = (r + OFFSET) % 24. */
const Engine = (() => {
  const PLAYER = 0, BOT = 1;
  const OFFSET = [0, 12];
  const OFF = 24; // цель «снять с доски»

  const createState = () => {
    const s = { pos: [new Array(24).fill(0), new Array(24).fill(0)], off: [0, 0] };
    s.pos[PLAYER][0] = 15;
    s.pos[BOT][0] = 15;
    return s;
  };

  const clone = s => ({ pos: [s.pos[0].slice(), s.pos[1].slice()], off: s.off.slice() });
  const toAbs = (side, r) => (r + OFFSET[side]) % 24;
  const toRel = (side, abs) => (abs - OFFSET[side] + 24) % 24;

  const allHome = (s, side) => {
    for (let r = 0; r < 18; r++) if (s.pos[side][r]) return false;
    return true;
  };

  /* Правило шести: нельзя запереть соперника шестью занятыми пунктами подряд,
     если впереди этого забора нет ни одной его фишки. */
  const illegalBlock = (s, side) => {
    const opp = 1 - side;
    if (s.off[opp] > 0) return false;
    let run = 0;
    for (let r = 0; r < 24; r++) {
      run = s.pos[side][toRel(side, toAbs(opp, r))] ? run + 1 : 0;
      if (run >= 6) {
        let ahead = false;
        for (let k = r + 1; k < 24; k++) if (s.pos[opp][k]) { ahead = true; break; }
        if (!ahead) return true;
      }
    }
    return false;
  };

  /* Контекст хода: сколько фишек уже снято с головы и сколько разрешено. */
  const createTurn = (s, side, dice) => {
    const firstTurn = s.pos[side][0] === 15;
    const special = dice[0] === dice[1] && [3, 4, 6].includes(dice[0]);
    return { headUsed: 0, headLimit: firstTurn && special ? 2 : 1 };
  };

  /* Один шаг одной фишкой. Возвращает цель или null. */
  const target = (s, side, from, die, turn) => {
    if (!s.pos[side][from]) return null;
    if (from === 0 && turn.headUsed >= turn.headLimit) return null;
    const to = from + die;
    if (to < 24) {
      return s.pos[1 - side][toRel(1 - side, toAbs(side, to))] ? null : to;
    }
    // выбрасывание
    if (!allHome(s, side)) return null;
    if (to === 24) return OFF;
    for (let r = 18; r < from; r++) if (s.pos[side][r]) return null;
    return OFF;
  };

  const apply = (s, side, move) => {
    const n = clone(s);
    n.pos[side][move.from]--;
    if (move.to === OFF) n.off[side]++; else n.pos[side][move.to]++;
    return n;
  };

  const nextTurn = (turn, move) => ({
    headUsed: turn.headUsed + (move.from === 0 ? 1 : 0),
    headLimit: turn.headLimit
  });

  const removeAt = (arr, i) => arr.slice(0, i).concat(arr.slice(i + 1));

  const rawMoves = (s, side, dice, turn) => {
    const res = [];
    const seen = new Set();
    dice.forEach((die, i) => {
      if (seen.has(die)) return;
      seen.add(die);
      for (let from = 0; from < 24; from++) {
        const to = target(s, side, from, die, turn);
        if (to !== null) res.push({ from, to, die, dieIndex: i });
      }
    });
    return res;
  };

  /* Все допустимые итоги хода: используется максимум костей,
     а если можно сыграть только одну — то большую. */
  const analyse = (s, side, dice, turn) => {
    const memo = new Map();
    const key = (st, d, t) => st.pos[side].join() + '|' + st.off[side] + '|' + d.join() + '|' + t.headUsed;

    // сколько ещё костей можно сыграть, закончив в законной позиции (-1 — никак)
    const depth = (st, d, t) => {
      const k = key(st, d, t);
      if (memo.has(k)) return memo.get(k);
      let best = illegalBlock(st, side) ? -1 : 0;
      for (const m of rawMoves(st, side, d, t)) {
        if (best === d.length) break;
        const sub = depth(apply(st, side, m), removeAt(d, m.dieIndex), nextTurn(t, m));
        if (sub >= 0) best = Math.max(best, sub + 1);
      }
      memo.set(k, best);
      return best;
    };

    const max = Math.max(0, depth(s, dice, turn));
    return { max, depth };
  };

  /* Разрешённые следующие шаги. need — сколько костей ещё обязательно сыграть. */
  const legalMoves = (s, side, dice, turn, need) => {
    if (!need) return [];
    const { depth } = analyse(s, side, dice, turn);
    return rawMoves(s, side, dice, turn).filter(m =>
      depth(apply(s, side, m), removeAt(dice, m.dieIndex), nextTurn(turn, m)) >= need - 1);
  };

  /* Начало хода: обязательное число шагов и, возможно, обязательная кость. */
  const startTurn = (s, side, dice) => {
    const turn = createTurn(s, side, dice);
    const need = analyse(s, side, dice, turn).max;
    let playable = dice.slice();
    if (need === 1 && dice.length === 2 && dice[0] !== dice[1]) {
      const big = Math.max(...dice);
      if (legalMoves(s, side, [big], turn, 1).length) playable = [big];
    }
    return { turn, need, playable };
  };

  /* Все различные позиции в конце хода вместе с путём (для бота). */
  const turnResults = (s, side, dice) => {
    const { turn, need, playable } = startTurn(s, side, dice);
    const results = new Map();
    if (!need) return [];
    const visited = new Set();
    const walk = (st, d, t, path) => {
      if (path.length === need) {
        const k = st.pos[side].join() + st.off[side];
        if (!results.has(k) && !illegalBlock(st, side)) results.set(k, { state: st, path });
        return;
      }
      const k = st.pos[side].join() + '|' + st.off[side] + '|' + d.join() + '|' + t.headUsed;
      if (visited.has(k)) return;
      visited.add(k);
      for (const m of rawMoves(st, side, d, t)) {
        walk(apply(st, side, m), removeAt(d, m.dieIndex), nextTurn(t, m), path.concat(m));
      }
    };
    walk(s, playable, turn, []);
    return [...results.values()];
  };

  /* Вынужденное снятие: если при любой игре оставшихся костей позиция в конце
     одна и та же и все шаги — снятие фишек, выбора нет. Возвращает шаги или null. */
  const forcedBearOff = (s, side, dice, turn, need) => {
    if (!need || !allHome(s, side)) return null;
    const finals = new Set(), visited = new Set();
    let path = null;
    const walk = (st, d, t, left, steps) => {
      if (finals.size > 1) return;
      if (!left) {
        finals.add(st.pos[side].join() + '|' + st.off[side]);
        if (!path) path = steps;
        return;
      }
      const k = st.pos[side].join() + '|' + d.join();
      if (visited.has(k)) return;
      visited.add(k);
      for (const m of legalMoves(st, side, d, t, left)) {
        walk(apply(st, side, m), removeAt(d, m.dieIndex), nextTurn(t, m), left - 1, steps.concat(m));
      }
    };
    walk(s, dice, turn, need, []);
    return finals.size === 1 && path.every(m => m.to === OFF) ? path : null;
  };

  return { forcedBearOff, PLAYER, BOT, OFF, createState, clone, toAbs, toRel, allHome, illegalBlock,
           createTurn, target, apply, nextTurn, legalMoves, startTurn, turnResults };
})();

/* ---------- Bot: оценка позиции и выбор хода ----------------------------- */
const Bot = (() => {
  const evaluate = (s, side) => {
    const me = s.pos[side], opp = 1 - side, their = s.pos[opp];
    let score = s.off[side] * 14;

    // «гонка»: фишки разошлись и больше не мешают друг другу
    const meets = (a, b) => {
      let last = 24;
      for (let r = 23; r >= 0; r--) if (s.pos[b][r]) last = r;
      return s.pos[a].some((n, r) => n && Engine.toRel(b, Engine.toAbs(a, r)) > last);
    };
    if (!meets(side, opp) && !meets(opp, side)) {
      let race = s.off[side] * 30;
      for (let r = 0; r < 24; r++) race -= r < 18 ? me[r] * (18 - r + 2) : me[r] * me[r] * 0.05;
      return race;
    }

    // есть ли ещё борьба: мешают ли фишки друг другу
    let oppLast = 24;
    for (let r = 23; r >= 0; r--) if (their[r]) oppLast = r;

    for (let r = 0; r < 24; r++) {
      const n = me[r];
      if (!n) continue;
      score += n * r * 0.22;                        // продвижение
      if (r >= 18) score += n * 2.5;                // фишки в доме
      const asOpp = Engine.toRel(opp, Engine.toAbs(side, r));
      if (asOpp >= oppLast) {                       // пункт мешает сопернику
        score += 2.2;                               // занимать больше пунктов
        if (asOpp < 12) score += 0.8;               // особенно в его начале
      }
      if (r > 0 && r < 18 && n > 3) score -= (n - 3) * 0.9;   // не строить башни
      if (r >= 18 && s.off[side] === 0) score += 0.4;
    }
    score -= me[0] * me[0] * 0.12;                  // быстрее разгружать голову

    // заборы перед фишками соперника
    for (let r = 0; r < 24; r++) {
      if (!their[r]) continue;
      let blocked = 0;
      for (let d = 1; d <= 6 && r + d < 24; d++) {
        if (me[Engine.toRel(side, Engine.toAbs(opp, r + d))]) blocked++;
      }
      score += blocked * blocked * 0.16 * Math.min(their[r], 3);
    }
    return score;
  };

  /* mistake — вероятность сознательно выбрать ход послабее (кости не подделываются). */
  const choose = (state, side, dice, mistake, rnd = Math.random) => {
    const options = Engine.turnResults(state, side, dice);
    if (!options.length) return null;
    options.forEach(o => { o.score = evaluate(o.state, side); });
    options.sort((a, b) => b.score - a.score);
    let index = 0;
    if (options.length > 1 && rnd() < mistake) {
      const n = options.length;
      const lo = Math.max(1, Math.floor(n * 0.15));
      const hi = Math.max(lo + 1, Math.ceil(n * 0.75));
      index = Math.min(n - 1, lo + Math.floor(rnd() * (hi - lo)));
    }
    return options[index];
  };

  /* Сила 90% — всегда лучший найденный ход, 30% — почти всегда неточный. */
  const mistakeFor = strength => CONFIG.BOT_MAX_MISTAKE *
    (CONFIG.BOT_MAX_STRENGTH - strength) / (CONFIG.BOT_MAX_STRENGTH - CONFIG.BOT_MIN_STRENGTH);

  return { evaluate, choose, mistakeFor };
})();

/* ---------- Всё, что ниже, работает только в браузере -------------------- */
if (typeof document !== 'undefined') (() => {
  const { PLAYER, BOT, OFF } = Engine;
  const $ = sel => document.querySelector(sel);
  const wait = ms => new Promise(res => setTimeout(res, ms));
  const el = (tag, cls, parent) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (parent) parent.appendChild(node);
    return node;
  };

  /* ---------- Store ------------------------------------------------------ */
  const Store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem('nardy.' + key);
        return v === null ? fallback : JSON.parse(v);
      } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('nardy.' + key, JSON.stringify(value)); } catch { /* приватный режим */ }
    }
  };

  /* ---------- Sound ------------------------------------------------------ */
  const Sound = (() => {
    const load = name => {
      const audio = new Audio(`assets/sounds/${name}.wav`);
      audio.preload = 'auto';
      return audio;
    };
    // несколько записей, чтобы звуки не повторялись
    const rolls = ['dice-roll', 'dice-roll-2', 'dice-roll-3', 'dice-roll-4'].map(load);
    const checkers = ['checker-1', 'checker-2', 'checker-3'].map(load);
    let enabled = Store.get('sound', true);
    let lastRoll = null;

    function play(audio, volume) {
      audio.muted = false;
      audio.preservesPitch = false;
      audio.playbackRate = 0.95 + Math.random() * 0.1;
      audio.volume = volume;
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }

    return {
      get enabled() { return enabled; },
      /* Вызывается из клика «Играть»: снимает ограничение автозапуска. */
      unlock() {
        rolls.concat(checkers).forEach(a => {
          a.muted = true;
          a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; })
            .catch(() => { a.muted = false; });
        });
      },
      toggle() {
        enabled = !enabled;
        Store.set('sound', enabled);
        if (!enabled) rolls.concat(checkers).forEach(a => a.pause());
      },
      roll() {
        if (!enabled) return;
        const choices = rolls.filter(a => a !== lastRoll);
        lastRoll = choices[Math.floor(Math.random() * choices.length)];
        play(lastRoll, 0.95);
      },
      /* Стук фишки — в момент, когда она доезжает до пункта. */
      checker() {
        if (!enabled) return;
        setTimeout(() => {
          if (enabled) play(checkers[Math.floor(Math.random() * checkers.length)], 0.8);
        }, 230);
      }
    };
  })();

  /* ---------- UI: геометрия доски в условных единицах 19.85 × 13.3 ---------- */
  const UI = (() => {
    const W = 19.85, H = 13.3, SIZE = 0.98;
    const CW = 1.35;                         // ширина пункта
    const EDGE = 0.45;                       // толщина деревянной рамки
    const board = $('#board');
    const pct = (v, total) => (v / total * 100) + '%';
    const colX = col => (col < 6 ? EDGE + col * CW : 9.53 + (col - 6) * CW); // левый край колонки
    const isTop = abs => abs < 12;
    const column = abs => (isTop(abs) ? 11 - abs : abs - 12);

    const points = [], trays = [], pieces = [[], []];
    let seq = 0;

    const place = (node, x, y, w, h) => Object.assign(node.style, {
      left: pct(x, W), top: pct(y, H), width: pct(w, W), height: pct(h, H)
    });

    function build(onPoint, onTray) {
      corners = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => {
        const c = el('i', 'corner', board);
        c.style.left = x + '%';
        c.style.top = y + '%';
        return c;
      });
      // две створки доски и жёлоб для снятых фишек
      [['leaf', 0, 9], ['leaf', 9.08, 9], ['trough', 18.2, 1.65]].forEach(([cls, x, w]) => {
        const part = el('div', cls, board);
        place(part, x, 0, w, H);
        if (cls === 'leaf') el('span', 'mark', part).textContent = x ? 'NƏRD' : 'ARTYOM';
      });
      for (let abs = 0; abs < 24; abs++) {
        const b = el('button', `point point--${isTop(abs) ? 'top' : 'bottom'} point--${(column(abs) + (isTop(abs) ? 0 : 1)) % 2 ? 'dark' : 'light'}`, board);
        b.type = 'button';
        place(b, colX(column(abs)), isTop(abs) ? EDGE : H - EDGE - 5.1, CW, 5.1);
        el('i', 'point__tri', b);
        el('span', 'point__count', b);
        // мышь и касание обрабатывает доска; click здесь — только для клавиатуры
        b.addEventListener('click', e => { if (e.detail === 0) onPoint(abs); });
        points[abs] = b;
      }
      [PLAYER, BOT].forEach(side => {
        const t = el('button', `tray tray--${side === PLAYER ? 'player' : 'bot'}`, board);
        t.type = 'button';
        t.setAttribute('aria-label', side === PLAYER ? 'Снять фишку' : 'Дом соперника');
        place(t, 18.5, side === PLAYER ? H - EDGE - 5.4 : EDGE, 1.05, 5.4);
        t.addEventListener('click', e => { if (e.detail === 0) onTray(side); });
        trays[side] = t;
      });
      [PLAYER, BOT].forEach(side => {
        for (let i = 0; i < 15; i++) {
          const node = el('div', `checker checker--${side === PLAYER ? 'player' : 'bot'}`, board);
          pieces[side].push({ node, r: 0, seq: 0 });
        }
      });
    }

    function reset() {
      [PLAYER, BOT].forEach(side => pieces[side].forEach(p => { p.r = 0; p.seq = ++seq; }));
      layout();
    }

    /* Расставить все фишки по их пунктам (CSS-переход даёт анимацию). */
    function layout() {
      [PLAYER, BOT].forEach(side => {
        const stacks = new Map();
        pieces[side].slice().sort((a, b) => a.seq - b.seq).forEach(p => {
          if (!stacks.has(p.r)) stacks.set(p.r, []);
          stacks.get(p.r).push(p);
        });
        stacks.forEach((stack, r) => {
          if (r === OFF) {
            stack.forEach((p, i) => {
              const y = side === PLAYER ? H - EDGE - 0.38 - i * 0.34 : EDGE + 0.06 + i * 0.34;
              p.node.classList.add('checker--off');
              place(p.node, 18.56, y, 0.93, 0.31);
              p.node.style.zIndex = 10 + i;
            });
            return;
          }
          const abs = Engine.toAbs(side, r);
          const step = stack.length > 1 ? Math.min(SIZE * 0.96, 4.3 / (stack.length - 1)) : 0;
          stack.forEach((p, i) => {
            const x = colX(column(abs)) + (CW - SIZE) / 2;
            const y = isTop(abs) ? EDGE + 0.05 + i * step : H - EDGE - 0.05 - SIZE - i * step;
            p.node.classList.remove('checker--off');
            place(p.node, x, y, SIZE, SIZE);
            p.node.style.zIndex = 10 + i;
          });
        });
      });
      for (let abs = 0; abs < 24; abs++) {
        const n = pieces.reduce((sum, list, side) =>
          sum + list.filter(p => p.r !== OFF && Engine.toAbs(side, p.r) === abs).length, 0);
        points[abs].querySelector('.point__count').textContent = n > 5 ? n : '';
        points[abs].setAttribute('aria-label', `Пункт ${24 - abs}, фишек: ${n}`);
      }
    }

    function move(side, m) {
      const stack = pieces[side].filter(p => p.r === m.from).sort((a, b) => a.seq - b.seq);
      const piece = stack[stack.length - 1];
      piece.r = m.to;
      piece.seq = ++seq;
      piece.node.classList.add('checker--moving');
      setTimeout(() => piece.node.classList.remove('checker--moving'), 520);
      layout();
    }

    /* Подсветка: movable — откуда можно ходить, selected, targets — куда. */
    function highlight({ movable = [], selected = null, targets = [], side = PLAYER } = {}) {
      points.forEach(p => p.classList.remove('is-movable', 'is-selected', 'is-target'));
      trays.forEach(t => t.classList.remove('is-target'));
      pieces.forEach(list => list.forEach(p => p.node.classList.remove('is-movable', 'is-selected')));
      const mark = (r, cls) => {
        if (r === OFF) { trays[side].classList.add(cls); return; }
        points[Engine.toAbs(side, r)].classList.add(cls);
        const stack = pieces[side].filter(p => p.r === r).sort((a, b) => a.seq - b.seq);
        if (stack.length && cls !== 'is-target') stack[stack.length - 1].node.classList.add(cls);
      };
      movable.forEach(r => mark(r, 'is-movable'));
      if (selected !== null) mark(selected, 'is-selected');
      targets.forEach(r => mark(r, 'is-target'));
    }

    /* Кубики */
    const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
    /* Настоящий кубик из шести граней. Передняя (верхняя на доске) — результат. */
    const SIDES = { 1: [2, 3], 2: [6, 3], 3: [2, 6], 4: [2, 1], 5: [1, 3], 6: [5, 3] }; // соседние грани: сверху и справа
    const dieNode = (value, parent) => {
      const d = el('div', 'die', parent);
      const cube = el('div', 'cube', d);
      const [top, right] = SIDES[value];
      [['front', value], ['top', top], ['right', right], ['left', 7 - right], ['bottom', 7 - top], ['back', 7 - value]]
        .forEach(([face, v]) => {
          const f = el('div', 'face face--' + face, cube);
          for (let i = 0; i < 9; i++) el('span', PIPS[v].includes(i) ? 'pip' : '', f);
        });
      d.setAttribute('aria-label', 'Кость: ' + value);
      return d;
    };

    /* На доске всегда две кости; при дубле рядом счётчик оставшихся ходов. */
    function showDice(side, dice) {
      const box = $('#dice');
      box.innerHTML = '';
      box.className = 'dice dice--' + (side === PLAYER ? 'player' : 'bot');
      dice.slice(0, 2).forEach((v, i) => {
        const d = dieNode(v, box);
        // кости ложатся чуть по-разному при каждом броске
        const rnd = k => (Math.random() - 0.5) * k;
        d.style.setProperty('--rot', rnd(50) + 'deg');
        d.style.setProperty('--dy', (i ? 1.6 : -1.6) + rnd(1.6) + 'cqw');
        d.classList.add('die--rolling');
      });
      if (dice.length === 4) el('b', 'dice__count', box);
    }

    /* Потушить использованные кости. remaining — несыгранные значения,
       movesLeft — сколько ходов ещё можно сделать. */
    function markDice(all, remaining, movesLeft) {
      const nodes = [...$('#dice').querySelectorAll('.die')];
      if (all.length === 4) {            // дубль: каждая кость — это два хода
        const used = 4 - remaining.length;
        nodes.forEach((node, i) => {
          node.classList.toggle('die--used', used >= (i + 1) * 2);
          node.classList.toggle('die--half', used === i * 2 + 1);
        });
        const count = $('#dice .dice__count');
        count.textContent = '×' + movesLeft;
        count.hidden = !movesLeft;
        return;
      }
      nodes.forEach((node, i) => node.classList.toggle('die--used', !remaining.includes(all[i])));
    }

    const clearDice = () => { $('#dice').innerHTML = ''; };

    /* Розыгрыш первого хода: по одной кости каждой стороне. */
    function showOpening(mine, theirs, rival) {
      const box = $('#opening');
      box.innerHTML = '';
      box.hidden = false;
      [['player', 'Вы', mine, theirs], ['bot', rival, theirs, mine]].forEach(([who, label, v, other]) => {
        const side = el('div', `lot lot--${who}${v > other ? ' lot--winner' : ''}`, box);
        dieNode(v, side).classList.add('die--rolling');
        el('span', '', side).textContent = label + ': ' + v;
      });
    }
    const hideOpening = () => { $('#opening').hidden = true; };

    let toastTimer;
    function toast(text) {
      const t = $('#toast');
      t.textContent = text;
      t.classList.add('is-visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => t.classList.remove('is-visible'), 2400);
    }

    /* Снимок расположения фишек — для кнопки «Назад». */
    const snapshot = () => pieces.map(list => list.map(p => [p.r, p.seq]));
    function restore(snap) {
      snap.forEach((list, side) => list.forEach(([r, s], i) => Object.assign(pieces[side][i], { r, seq: s })));
      layout();
    }

    /* Доска наклонена в 3D, поэтому экранные координаты переводим в координаты
       доски через проективное преобразование по четырём её углам. */
    let corners = [];
    function toBoard(x, y) {
      const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
      const m = [];
      corners.forEach((c, i) => {
        const { x: X, y: Y } = c.getBoundingClientRect(), [u, v] = uv[i];
        m.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y, u], [0, 0, 0, X, Y, 1, -v * X, -v * Y, v]);
      });
      for (let col = 0; col < 8; col++) {          // метод Гаусса
        let p = col;
        for (let r = col + 1; r < 8; r++) if (Math.abs(m[r][col]) > Math.abs(m[p][col])) p = r;
        [m[col], m[p]] = [m[p], m[col]];
        for (let r = 0; r < 8; r++) {
          if (r === col) continue;
          const k = m[r][col] / m[col][col];
          for (let j = col; j < 9; j++) m[r][j] -= k * m[col][j];
        }
      }
      const h = m.map((row, i) => row[8] / row[i]);
      const w = h[6] * x + h[7] * y + 1;
      return { u: (h[0] * x + h[1] * y + h[2]) / w, v: (h[3] * x + h[4] * y + h[5]) / w };
    }

    /* Что находится под курсором: { abs } — пункт, { off: true } — жёлоб, null — мимо. */
    function hit(x, y) {
      const { u, v } = toBoard(x, y);
      const ux = u * W, uy = v * H;
      if (ux < 0 || ux > W || uy < 0 || uy > H) return null;
      if (ux >= 18.2) return uy > H / 2 ? { off: true } : null;
      for (let abs = 0; abs < 24; abs++) {
        const left = colX(column(abs));
        if (ux >= left && ux < left + CW && isTop(abs) === uy < H / 2) return { abs };
      }
      return null;
    }

    /* Верхняя фишка игрока на пункте r «прилипает» к курсору. */
    function grab(r) {
      const stack = pieces[PLAYER].filter(p => p.r === r).sort((a, b) => a.seq - b.seq);
      const node = stack[stack.length - 1].node;
      node.classList.add('is-dragged');
      return node;
    }
    function drag(node, x, y) {
      const { u, v } = toBoard(x, y);
      node.style.left = `calc(${u * 100}% - ${SIZE / W * 50}%)`;
      node.style.top = `calc(${v * 100}% - ${SIZE / H * 50}%)`;
    }
    function hover(h) {
      points.forEach((p, abs) => p.classList.toggle('is-hover', !!h && h.abs === abs));
    }
    function release(node) {
      node.classList.remove('is-dragged');
      hover(null);
      layout();
    }

    return { showOpening, hideOpening, snapshot, restore, hit, grab, drag, hover, release, board, build, reset, move, highlight, showDice, markDice, clearDice, toast };
  })();

  /* ---------- Результаты и анимации победы ------------------------------- */
  const Result = (() => {
    const overlay = $('#result');
    const TYPES = {
      win:  { title: 'Победа', icon: 'trophy', text: 'Вы первыми вывели все фишки. Отличная игра!' },
      mars: { title: 'Марс!', icon: 'trophy', text: 'Марс — соперник не успел вывести ни одной фишки' },
      loss: { title: 'Поражение', icon: 'trophy', text: 'Соперник первым вывел все фишки. Возьмите реванш!' },
      lossMars: { title: 'Марс', icon: 'star', text: 'Марс — вы не успели вывести ни одной фишки' },
      draw: { title: 'Ничья', icon: 'handshake', text: 'Обе стороны вывели все фишки за равное число ходов' }
    };

    /* Одна фишка стопки прилетает из случайной точки экрана. */
    function disc(stage, side, x, level, delay, kind) {
      const d = el('div', `stack-disc stack-disc--${side === PLAYER ? 'player' : 'bot'}`, stage);
      d.style.left = `calc(50% + ${x}px)`;
      d.style.bottom = `${level * 7}px`;
      d.style.zIndex = level;
      const fx = (Math.random() - 0.5) * Math.min(innerWidth, 700);
      const fy = -60 - Math.random() * 240;
      const frames = {
        win:  [{ transform: `translate(${fx}px, ${fy}px) scale(1.5)`, opacity: 0 }, { opacity: 1, offset: 0.2 },
               { transform: 'translate(0, -16px)', offset: 0.82 }, { transform: 'none', opacity: 1 }],
        mars: [{ transform: `translate(${fx * 1.3}px, ${fy}px) rotate(-540deg) scale(2.2)`, opacity: 0 }, { opacity: 1, offset: 0.2 },
               { transform: `translate(${-fx * 0.15}px, -70px) rotate(-90deg) scale(1.25)`, offset: 0.65 }, { transform: 'none', opacity: 1 }],
        loss: [{ transform: 'translateY(-60px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        draw: [{ transform: `translateX(${x < 0 ? -90 : 90}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }]
      }[kind];
      d.animate(frames, {
        duration: { win: 700, mars: 1000, loss: 900, draw: 1100 }[kind],
        delay, fill: 'backwards', easing: 'cubic-bezier(.25,.8,.3,1)'
      });
    }

    function animateStacks(kind, winner) {
      const stage = $('#result-stage');
      stage.innerHTML = '';
      if (kind === 'draw') {
        for (let i = 0; i < 8; i++) {
          disc(stage, PLAYER, -40, i, i * 110, 'draw');
          disc(stage, BOT, 40, i, i * 110 + 55, 'draw');
        }
      } else if (kind === 'mars') {
        // пирамида из трёх колонн: 4 — 7 — 4
        let n = 0;
        [[-58, 4], [58, 4], [0, 7]].forEach(([x, h]) => {
          for (let i = 0; i < h; i++) disc(stage, winner, x, i, n++ * 130, 'mars');
        });
      } else {
        for (let i = 0; i < 15; i++) {
          disc(stage, winner, 0, i, i * (kind === 'win' ? 120 : 90), kind);
        }
      }
    }

    function confetti(count) {
      const box = $('#confetti');
      box.innerHTML = '';
      const colors = ['#ffe29a', '#8b3dff', '#e9e3ff', '#c04cff', '#59d98a'];
      for (let i = 0; i < count; i++) {
        const c = el('i', '', box);
        c.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};` +
          `animation-delay:${Math.random() * 1.8}s;animation-duration:${2.6 + Math.random() * 2}s`;
      }
    }

    function show(outcome, mars) {
      const type = outcome === 'draw' ? 'draw' : outcome === 'player' ? (mars ? 'mars' : 'win') : (mars ? 'lossMars' : 'loss');
      const info = TYPES[type];
      overlay.className = 'result result--' + (type === 'lossMars' ? 'loss result--loss-mars' : type);
      $('#result-title').textContent = info.title;
      $('#result-text').textContent = info.text;
      $('#result-icon').src = `assets/icons/${info.icon}.svg`;
      overlay.hidden = false;
      const kind = type === 'lossMars' ? 'loss' : type;
      animateStacks(kind, outcome === 'bot' ? BOT : PLAYER);
      confetti(type === 'mars' ? 140 : type === 'win' ? 60 : 0);
      $('#btn-again').focus();
    }

    const hide = () => { overlay.hidden = true; $('#confetti').innerHTML = ''; };
    return { show, hide };
  })();

  /* ---------- Game: состояние партии и очередность ----------------------- */
  const Game = (() => {
    let state, side, phase = 'menu', dice, remaining, turn, need, selected = null, legal = [];
    let undoStack = [];      // шаги текущего хода игрока
    let drag = null;         // перетаскиваемая фишка
    let firstMover = PLAYER;
    let pendingWin = null;   // кто уже вывел всё, пока соперник делает последний ход
    let gameId = 0;          // чтобы отменить таймеры после «Новая игра»
    let turnStart = 0;
    let bot = null, rival = '';

    const faceCache = new Map();
    const faceOf = b => {
      if (!faceCache.has(b)) faceCache.set(b, Roster.avatar(b.look));
      return faceCache.get(b);
    };
    const levelOf = b => `${Roster.level(b.strength)} · ${b.strength}%`;

    function setOpponent(next) {
      bot = next;
      rival = bot.name;
      $('#bot-name').textContent = bot.name;
      $('#bot-avatar').src = faceOf(bot);
      $('#bot-level').textContent = levelOf(bot);
    }

    /* ---------- Зал со столами ------------------------------------------ */
    const rand = n => Math.floor(Math.random() * n);
    const tables = [];
    let myTable = null, sitTimer = null, lobbyTick = 0;

    /* Свободный игрок, которого сейчас нет ни за одним столом. */
    function freePlayer() {
      const busy = new Set(tables.flatMap(t => t.players));
      let p;
      do p = Roster.bots[rand(Roster.bots.length)]; while (busy.has(p) || p === bot);
      return p;
    }

    /* Партия между двумя игроками зала идёт по настоящим правилам. */
    function startMatch(t) {
      t.kind = 'playing';
      const first = rand(2);
      t.match = { state: Engine.createState(), side: first, first, pending: null, winner: null, rest: 0, turns: 0 };
    }

    function stepMatch(t) {
      const m = t.match;
      if (m.winner !== null) {
        if (--m.rest > 0) return;
        // партия окончена: проигравший уходит, победитель ждёт нового соперника
        const stays = m.winner === 'draw' ? rand(2) : m.winner;
        t.players = Math.random() < 0.6 ? [t.players[stays]] : [];
        t.kind = t.players.length ? 'waiting' : 'empty';
        t.match = null;
        return;
      }
      const a = 1 + rand(6), b = 1 + rand(6);
      const move = Bot.choose(m.state, m.side, a === b ? [a, a, a, a] : [a, b],
                              Bot.mistakeFor(t.players[m.side].strength));
      if (move) m.state = move.state;
      m.turns++;
      const other = 1 - m.side;
      const finished = m.state.off[m.side] === 15;
      if (m.pending !== null) m.winner = finished ? 'draw' : m.pending;
      else if (finished && m.side === m.first && 15 - m.state.off[other] <= 4) m.pending = m.side;
      else if (finished) m.winner = m.side;
      if (m.winner !== null) m.rest = 3;
      m.side = other;
    }

    function tableHtml(t) {
      const seat = p => `<span class="seat"><img src="${faceOf(p)}" alt=""><b>${p.name}</b><small>${p.strength}%</small></span>`;
      const free = text => `<span class="seat seat--free"><i>+</i><b>${text}</b></span>`;
      const head = status => `<span class="table__head">Стол №${t.id}<em>${status}</em></span>`;
      if (t === myTable) {
        return head('Ваш стол') + `<span class="table__seats">${free('Вы')}<span class="vs">—</span>${free('…')}</span>` +
               '<span class="table__note">Ждём соперника…</span>';
      }
      if (t.kind === 'playing') {
        const { state, winner } = t.match;
        const note = winner === null ? `Ход ${t.match.turns} · снято ${state.off[0]} : ${state.off[1]}`
          : winner === 'draw' ? 'Ничья' : `Победа: ${t.players[winner].name}`;
        return head('Идёт игра') + `<span class="table__seats">${seat(t.players[0])}<span class="vs">VS</span>${seat(t.players[1])}</span>` +
               `<span class="table__note">${note}</span>`;
      }
      const waiting = t.kind === 'waiting';
      return head(waiting ? 'Есть место' : 'Свободен') +
        `<span class="table__seats">${waiting ? seat(t.players[0]) : free('Свободно')}<span class="vs">—</span>${free('Свободно')}</span>` +
        `<button type="button" class="btn btn--primary" data-table="${t.id}">${waiting ? 'Сесть и играть' : 'Занять стол'}</button>`;
    }

    /* Перерисовываем только те столы, где что-то изменилось. */
    function drawTables() {
      tables.forEach(t => {
        const html = tableHtml(t);
        if (html !== t.html) {
          t.html = t.node.innerHTML = html;
          t.node.className = `table table--${t === myTable ? 'mine' : t.kind}`;
        }
      });
      const playing = tables.filter(t => t.kind === 'playing').length;
      $('#hall-count').textContent = `играют: ${playing} · свободны места: ${tables.length - playing}`;
    }

    function buildHall() {
      const plan = ['playing', 'waiting', 'playing', 'empty', 'waiting', 'playing',
                    'waiting', 'playing', 'empty', 'waiting', 'playing', 'waiting'];
      plan.forEach((kind, i) => {
        const t = { id: i + 1, kind, players: [], match: null, html: '', node: el('div', 'table', $('#tables')) };
        tables.push(t);
        if (kind === 'waiting') t.players = [freePlayer()];
        if (kind === 'playing') {
          t.players = [freePlayer()];
          t.players.push(freePlayer());
          startMatch(t);
          for (let n = 6 + rand(40); n > 0 && t.match.winner === null; n--) stepMatch(t);
        }
      });
      $('#tables').addEventListener('click', e => {
        const button = e.target.closest('[data-table]');
        if (button) joinTable(tables[button.dataset.table - 1]);
      });
      drawTables();
      setInterval(liveHall, 2500);
    }

    /* Жизнь зала: идут партии, игроки приходят и садятся друг к другу. */
    function liveHall() {
      if ($('#start').hidden) return;
      tables.filter(t => t.kind === 'playing').forEach(stepMatch);
      if (++lobbyTick % 3 === 0) {
        const count = kind => tables.filter(t => t.kind === kind && t !== myTable).length;
        const any = kind => {
          const list = tables.filter(t => t.kind === kind && t !== myTable);
          return list[rand(list.length)];
        };
        if (count('waiting') < 4 && count('empty') > 1) {
          const t = any('empty');
          t.players = [freePlayer()];
          t.kind = 'waiting';
        } else if (count('waiting') > 3 && count('playing') < 6) {
          const t = any('waiting');
          t.players.push(freePlayer());
          startMatch(t);
        }
      }
      drawTables();
    }

    function sitDown(t, opponent) {
      myTable = null;
      t.players = [opponent];
      t.kind = 'waiting';
      setOpponent(opponent);
      $('#start').hidden = true;
      newGame();
    }

    function joinTable(t) {
      if (!t || t.kind === 'playing') return;
      Sound.unlock();
      clearTimeout(sitTimer);
      myTable = null;
      if (t.kind === 'waiting') { sitDown(t, t.players[0]); return; }
      // пустой стол: занимаем и ждём, пока кто-нибудь подсядет
      myTable = t;
      drawTables();
      sitTimer = setTimeout(() => sitDown(t, freePlayer()), 2000 + rand(2500));
    }

    function quickGame() {
      const waiting = tables.filter(t => t.kind === 'waiting');
      joinTable(waiting.length ? waiting[rand(waiting.length)] : tables.find(t => t.kind === 'empty'));
    }

    let score = Store.get('score', { player: 0, bot: 0, draws: 0 });
    let history = Store.get('history', []);

    const rollDie = () => 1 + Math.floor(Math.random() * 6);

    function renderPanel() {
      $('#score-player').textContent = score.player;
      $('#score-bot').textContent = score.bot;
      $('#off-player').textContent = state.off[PLAYER];
      $('#off-bot').textContent = state.off[BOT];
      const banner = $('#turn');
      banner.textContent = phase === 'over' ? 'Партия окончена' : side === null ? 'Розыгрыш хода'
        : side === PLAYER ? 'Ваш ход' : 'Ход соперника';
      banner.className = 'turn ' + (side === PLAYER ? 'turn--player' : 'turn--bot');
      $('#card-player').classList.toggle('is-active', side === PLAYER && phase !== 'over');
      $('#card-bot').classList.toggle('is-active', side === BOT && phase !== 'over');
      const mine = side === PLAYER && phase === 'move';
      $('#move-actions').hidden = !(side === PLAYER && (phase === 'move' || phase === 'moving'));
      $('#btn-confirm').disabled = !(mine && need === 0);
      $('#btn-undo').disabled = !(mine && undoStack.length);
      $('#btn-confirm').classList.toggle('is-ready', mine && need === 0);
    }

    /* Таймер хода: только показывает время, штрафов нет. */
    function tick() {
      [['player', PLAYER], ['bot', BOT]].forEach(([who, s]) => {
        const active = side === s && phase !== 'over' && phase !== 'menu';
        const sec = active ? Math.floor((Date.now() - turnStart) / 1000) : 0;
        $(`#time-${who}`).textContent =
          String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
        $(`#bar-${who}`).style.width = active ? Math.min(100, sec / 30 * 100) + '%' : '0';
      });
    }

    async function newGame() {
      const id = ++gameId;
      state = Engine.createState();
      pendingWin = null;
      cancelDrag();
      Result.hide();
      UI.reset();
      UI.highlight();
      UI.clearDice();
      UI.hideOpening();
      $('#toast').classList.remove('is-visible');
      side = null;
      phase = 'opening';
      undoStack = [];
      renderPanel();
      tick();

      // каждый бросает по кости: у кого больше, тот начинает
      let mine, theirs;
      do {
        await wait(600);
        if (id !== gameId) return;
        mine = rollDie();
        theirs = rollDie();
        Sound.roll();
        UI.showOpening(mine, theirs, rival);
        await wait(800);
        if (id !== gameId) return;
        if (mine === theirs) {
          UI.toast('Поровну — бросаем ещё раз');
          await wait(1000);
          if (id !== gameId) return;
        }
      } while (mine === theirs);

      firstMover = mine > theirs ? PLAYER : BOT;
      UI.toast(firstMover === PLAYER ? 'Вы начинаете игру' : `Начинает ${rival}`);
      await wait(1700);
      if (id !== gameId) return;
      UI.hideOpening();
      beginTurn(firstMover);
    }

    /* Каждый ход начинается с автоматического броска. */
    async function beginTurn(who) {
      const id = gameId;
      side = who;
      phase = 'wait';
      selected = null;
      legal = [];
      undoStack = [];
      need = 0;
      turnStart = Date.now();
      UI.highlight();
      renderPanel();
      tick();
      await wait(who === PLAYER ? 700 : 900);
      if (id !== gameId) return;
      UI.clearDice();
      Sound.roll();
      throwDice();
      await wait(750);
      if (id !== gameId) return;
      if (who === BOT) botMove(id); else playerMove(id);
    }

    function throwDice() {
      const a = rollDie(), b = rollDie();
      dice = a === b ? [a, a, a, a] : [a, b];
      UI.showDice(side, dice);
      const info = Engine.startTurn(state, side, dice);
      turn = info.turn;
      need = info.need;
      remaining = info.playable.slice();
      UI.markDice(dice, remaining, need);
    }

    /* --- Ход игрока --- */
    async function playerMove(id) {
      if (!need) {
        UI.toast('Нет доступных ходов — ход переходит сопернику');
        await wait(1600);
        if (id === gameId) endTurn();
        return;
      }
      // выбора нет — фишки снимаются сами, ход завершается без подтверждения
      if (await autoBearOff(id)) {
        await wait(700);
        if (id === gameId) endTurn();
        return;
      }
      if (id !== gameId) return;
      if (need < dice.length) UI.toast(`Можно сыграть только ${need} из ${dice.length}`);
      phase = 'move';
      refresh();
    }

    /* Снимает фишки по одной, если других вариантов не осталось. */
    async function autoBearOff(id) {
      const path = Engine.forcedBearOff(state, PLAYER, remaining, turn, need);
      if (!path) return false;
      phase = 'auto';
      selected = null;
      UI.highlight();
      renderPanel();
      UI.toast('Других ходов нет — фишки снимаются автоматически');
      for (const m of path) {
        await wait(450);
        if (id !== gameId) return false;
        commit(m);
      }
      return true;
    }

    function refresh() {
      legal = Engine.legalMoves(state, PLAYER, remaining, turn, need);
      if (selected !== null && !legal.some(m => m.from === selected)) selected = null;
      UI.highlight({
        movable: [...new Set(legal.map(m => m.from))],
        selected,
        targets: selected === null ? [] : [...reachable(selected).keys()]
      });
      renderPanel();
    }

    /* Куда может дойти выбранная фишка одной или несколькими костями подряд. */
    function reachable(from) {
      const found = new Map();
      const walk = (st, dc, t, left, at, path) => {
        for (const m of Engine.legalMoves(st, PLAYER, dc, t, left)) {
          if (m.from !== at) continue;
          const next = path.concat(m);
          if (!found.has(m.to) || found.get(m.to).length > next.length) found.set(m.to, next);
          if (m.to !== OFF) {
            walk(Engine.apply(st, PLAYER, m), dc.filter((_, i) => i !== m.dieIndex),
                 Engine.nextTurn(t, m), left - 1, m.to, next);
          }
        }
      };
      walk(state, remaining, turn, need, from, []);
      return found;
    }

    /* path — один или несколько шагов ОДНОЙ фишки: на экране она сразу идёт
       в конечный пункт, без заезда на промежуточный. */
    function commit(...path) {
      for (const m of path) {
        state = Engine.apply(state, side, m);
        turn = Engine.nextTurn(turn, m);
        remaining.splice(remaining.indexOf(m.die), 1);
        need--;
      }
      UI.move(side, { from: path[0].from, to: path[path.length - 1].to });
      Sound.checker();
      UI.markDice(dice, remaining, need);
      renderPanel();
    }

    /* Почему ход запрещён — короткое объяснение. */
    function reason(from, to) {
      if (to === OFF && !Engine.allHome(state, PLAYER)) return 'сначала соберите все фишки в доме';
      if (to !== OFF && to <= from) return 'фишки движутся только вперёд';
      if (to !== OFF && state.pos[BOT][Engine.toRel(BOT, Engine.toAbs(PLAYER, to))]) return 'пункт занят соперником';
      if (from === 0 && turn.headUsed >= turn.headLimit) return 'с «головы» за ход снимается только одна фишка';
      if (remaining.includes(to - from)) {
        const after = Engine.apply(state, PLAYER, { from, to });
        if (Engine.illegalBlock(after, PLAYER)) return 'нельзя запирать соперника шестью фишками подряд';
        return 'нужно использовать обе кости';
      }
      return 'такого числа нет на костях';
    }

    async function moveSelected(to) {
      const path = reachable(selected).get(to);
      if (!path) { UI.toast('Недопустимый ход: ' + reason(selected, to)); refresh(); return; }
      undoStack.push({ state: Engine.clone(state), turn: { ...turn }, remaining: remaining.slice(), need, pieces: UI.snapshot() });
      selected = null;
      UI.highlight();
      commit(...path);
      const id = gameId;
      if (await autoBearOff(id)) {
        // все 15 сняты — отменять нечего, партия завершается сразу
        if (state.off[PLAYER] === 15) {
          await wait(700);
          if (id === gameId) endTurn();
          return;
        }
      }
      if (id !== gameId) return;
      phase = 'move';
      refresh();
      if (!need) UI.toast('Нажмите «Подтвердить» или «Назад»');
    }

    function undo() {
      if (side !== PLAYER || phase !== 'move' || !undoStack.length) return;
      const prev = undoStack.pop();
      ({ state, turn, remaining, need } = prev);
      UI.restore(prev.pieces);
      Sound.checker();
      UI.markDice(dice, remaining, need);
      selected = null;
      $('#toast').classList.remove('is-visible');
      refresh();
    }

    function confirm() {
      if (side !== PLAYER || phase !== 'move' || need !== 0) return;
      phase = 'wait';
      $('#toast').classList.remove('is-visible');
      endTurn();
    }

    /* --- Выбор и перетаскивание --- */
    const notMyTurn = () => {
      if (phase === 'move' && side === PLAYER) return false;
      if (side === BOT && phase !== 'over') UI.toast('Сейчас ход соперника');
      return true;
    };

    /* Выбор фишки или ход выбранной (щелчок и клавиатура). */
    function onPoint(abs) {
      if (notMyTurn()) return;
      const r = Engine.toRel(PLAYER, abs);
      if (r === selected) { selected = null; refresh(); return; }
      if (selected !== null && reachable(selected).has(r)) { moveSelected(r); return; }
      if (state.pos[PLAYER][r]) {
        if (legal.some(m => m.from === r)) { selected = r; refresh(); return; }
        UI.toast(!need ? 'Все ходы сделаны: «Подтвердить» или «Назад»'
          : r === 0 && turn.headUsed >= turn.headLimit
            ? 'Недопустимый ход: с «головы» за ход снимается только одна фишка'
            : 'Недопустимый ход: этой фишкой сейчас ходить нельзя');
        return;
      }
      if (selected !== null) moveSelected(r);
    }

    function onTray(owner) {
      if (owner !== PLAYER || notMyTurn()) return;
      if (selected === null) { UI.toast('Сначала возьмите фишку в доме'); return; }
      moveSelected(OFF);
    }

    function cancelDrag() {
      if (!drag) return;
      UI.release(drag.node);
      drag = null;
    }

    function pointerDown(e) {
      if (e.button !== 0 || drag) return;
      const h = UI.hit(e.clientX, e.clientY);
      if (!h || h.off) { if (h) onTray(PLAYER); return; }
      const r = Engine.toRel(PLAYER, h.abs);
      const canGrab = phase === 'move' && side === PLAYER && legal.some(m => m.from === r) &&
                      !(selected !== null && selected !== r && reachable(selected).has(r));
      if (!canGrab) { onPoint(h.abs); return; }
      e.preventDefault();
      const wasSelected = selected === r;
      selected = r;
      refresh();
      drag = { r, node: UI.grab(r), x: e.clientX, y: e.clientY, moved: false, wasSelected, id: e.pointerId };
      UI.board.setPointerCapture(e.pointerId);
    }

    function pointerMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.moved = true;
      UI.drag(drag.node, e.clientX, e.clientY);
      UI.hover(UI.hit(e.clientX, e.clientY));
    }

    function pointerUp(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const { r, node, moved, wasSelected } = drag;
      const h = moved ? UI.hit(e.clientX, e.clientY) : null;
      drag = null;
      const to = h ? (h.off ? OFF : Engine.toRel(PLAYER, h.abs)) : null;
      // сначала ход (фишка скользит из руки на место), потом отпускаем
      node.classList.remove('is-dragged');
      UI.hover(null);
      if (to !== null && to !== r && reachable(r).has(to)) { moveSelected(to); return; }
      UI.release(node);
      if (!moved) { if (wasSelected) { selected = null; refresh(); } return; }
      if (to !== null && to !== r) UI.toast('Недопустимый ход: ' + reason(r, to));
      selected = null;
      refresh();
    }

    /* --- Ход бота --- */
    async function botMove(id) {
      phase = 'moving';
      const choice = Bot.choose(state, BOT, dice, Bot.mistakeFor(bot.strength));
      if (!choice) {
        UI.toast(`${rival}: нет доступных ходов`);
        await wait(1400);
      } else {
        for (const m of choice.path) {
          UI.highlight({ selected: m.from, targets: [m.to], side: BOT });
          await wait(CONFIG.BOT_STEP_MS * 0.55);
          if (id !== gameId) return;
          UI.highlight();
          commit(m);
          await wait(CONFIG.BOT_STEP_MS * 0.7);
          if (id !== gameId) return;
        }
      }
      if (id === gameId) endTurn();
    }

    /* --- Конец хода и партии --- */
    function endTurn() {
      const other = 1 - side;
      undoStack = [];
      if (pendingWin !== null) {
        finish(state.off[side] === 15 ? 'draw' : pendingWin);
      } else if (state.off[side] === 15) {
        // ничья возможна, только если начинавший закончил первым, а второй может успеть за ход
        if (side === firstMover && 15 - state.off[other] <= 4) {
          pendingWin = side;
          UI.toast(other === PLAYER ? 'Ваш последний ход: успейте вывести все фишки!' : 'Последний ход соперника');
          beginTurn(other);
        } else finish(side);
      } else beginTurn(other);
    }

    function finish(winner, resigned = false) {
      phase = 'over';
      UI.highlight();
      let outcome = 'draw', mars = false;
      if (winner !== 'draw') {
        outcome = winner === PLAYER ? 'player' : 'bot';
        mars = !resigned && state.off[1 - winner] === 0;
      }
      score[outcome === 'draw' ? 'draws' : outcome]++;
      history = history.concat(outcome).slice(-100);
      Store.set('score', score);
      Store.set('history', history);
      renderPanel();
      Result.show(outcome, mars);
      if (resigned) $('#result-text').textContent = 'Вы сдались — победа присуждается сопернику';
    }

    /* «Сдаться»: второе нажатие подтверждает. */
    let resignTimer = null;
    function disarmResign() {
      clearTimeout(resignTimer);
      resignTimer = null;
      $('#btn-resign span').textContent = 'Сдаться';
    }
    function resign() {
      if (phase === 'over' || phase === 'opening' || phase === 'menu') return;
      if (!resignTimer) {
        $('#btn-resign span').textContent = 'Точно сдаться?';
        resignTimer = setTimeout(disarmResign, 3000);
        return;
      }
      disarmResign();
      gameId++;
      cancelDrag();
      UI.clearDice();
      side = PLAYER;
      finish(BOT, true);
    }

    function showLobby() {
      gameId++;
      cancelDrag();
      disarmResign();
      Result.hide();
      UI.hideOpening();
      UI.clearDice();
      UI.reset();
      UI.highlight();
      state = Engine.createState();
      side = PLAYER;
      phase = 'menu';
      renderPanel();
      $('#lobby-name').textContent = $('#player-name').value;
      $('#lobby-wins').textContent = score.player;
      $('#start').hidden = false;
      drawTables();
    }

    /* --- Окна и кнопки --- */
    function showStats() {
      const total = score.player + score.bot + score.draws;
      $('#stat-total').textContent = total;
      $('#stat-wins').textContent = score.player;
      $('#stat-losses').textContent = score.bot;
      $('#stat-draws').textContent = score.draws;
      $('#stat-rate').textContent = total ? Math.round(score.player / total * 100) + '%' : '—';
      $('#stats').hidden = false;
    }

    function init() {
      UI.build(onPoint, onTray);
      state = Engine.createState();
      side = PLAYER;
      UI.reset();
      renderPanel();
      setInterval(tick, 500);

      UI.board.addEventListener('pointerdown', pointerDown);
      UI.board.addEventListener('pointermove', pointerMove);
      UI.board.addEventListener('pointerup', pointerUp);
      UI.board.addEventListener('pointercancel', () => { cancelDrag(); if (phase === 'move') refresh(); });

      $('#player-name').value = Store.get('playerName', 'Nəriman');

      $('#btn-start').addEventListener('click', quickGame);
      $('#btn-resign').addEventListener('click', resign);
      $('#btn-exit').addEventListener('click', showLobby);
      $('#lobby-name').textContent = $('#player-name').value;
      $('#lobby-wins').textContent = score.player;
      // список соперников: по 60 за раз, от сильных к слабым
      const sorted = Roster.bots.slice().sort((x, y) => y.strength - x.strength);
      let shown = 0;
      const moreBots = () => {
        sorted.slice(shown, shown + 60).forEach(b => {
          const li = el('li', '', $('#roster'));
          const img = el('img', '', li);
          img.src = Roster.avatar(b.look);
          img.alt = '';
          el('span', '', li).textContent = b.full;
          el('small', '', li).textContent = levelOf(b);
        });
        shown = Math.min(shown + 60, sorted.length);
        $('#roster-count').textContent = `Показано ${shown} из ${sorted.length}`;
        $('#roster-more').hidden = shown >= sorted.length;
      };
      $('#roster-more').addEventListener('click', moreBots);
      moreBots();
      let soonTimer;
      document.querySelectorAll('[data-soon]').forEach(b => b.addEventListener('click', () => {
        const t = $('#lobby-toast');
        t.textContent = `Раздел «${b.dataset.soon}» скоро появится`;
        t.classList.add('is-visible');
        clearTimeout(soonTimer);
        soonTimer = setTimeout(() => t.classList.remove('is-visible'), 2200);
      }));
      const setName = value => {
        const n = value.trim() || 'Nəriman';
        $('#player-name').value = $('#settings-name').value = $('#lobby-name').textContent = n;
        Store.set('playerName', n);
      };
      $('#settings-name').value = $('#player-name').value;
      $('#settings-name').addEventListener('change', e => setName(e.target.value));
      $('#player-name').addEventListener('change', e => setName(e.target.value));
      const drawSettingsSound = () => { $('#settings-sound').textContent = Sound.enabled ? 'Звук включён' : 'Звук выключен'; };
      $('#settings-sound').addEventListener('click', () => { $('#btn-sound').click(); drawSettingsSound(); });
      drawSettingsSound();
      $('#settings-full').addEventListener('click', () => $('#btn-full').click());
      buildHall();
      $('#btn-confirm').addEventListener('click', confirm);
      $('#btn-undo').addEventListener('click', undo);
      $('#btn-result-new').addEventListener('click', showLobby);
      $('#btn-again').addEventListener('click', () => newGame());

      const soundBtn = $('#btn-sound');
      const drawSound = () => {
        soundBtn.querySelector('img').src = `assets/icons/sound-${Sound.enabled ? 'on' : 'off'}.svg`;
        soundBtn.title = Sound.enabled ? 'Звук включён' : 'Звук выключен';
        soundBtn.setAttribute('aria-pressed', Sound.enabled);
      };
      soundBtn.addEventListener('click', () => { Sound.toggle(); drawSound(); });
      drawSound();

      $('#btn-full').addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.().catch(() => {});
      });

      document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
        if (b.dataset.open === 'stats') showStats(); else $('#' + b.dataset.open).hidden = false;
      }));
      document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => {
        if (e.target === m || e.target.closest('[data-close]')) m.hidden = true;
      }));
      $('#btn-score-reset').addEventListener('click', () => {
        score = { player: 0, bot: 0, draws: 0 };
        history = [];
        Store.set('score', score);
        Store.set('history', history);
        renderPanel();
        showStats();
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          document.querySelectorAll('.modal').forEach(m => { m.hidden = true; });
          cancelDrag();
          if (phase === 'move') { selected = null; refresh(); }
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') undo();
      });
    }

    return { init };
  })();

  Game.init();
})();

/* Для автоматических тестов в Node.js (в браузере не используется) */
if (typeof module !== 'undefined') module.exports = { Engine, Bot, Roster, CONFIG };
