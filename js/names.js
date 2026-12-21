

(function () {
  'use strict';

  

  const BAD_ROOTS = [
    'хуй', 'хуя', 'хуе', 'хуи', 'хуйн',
    'пизд', 'распизд', 'пиздец',
    'бляд', 'блят', 'блядь',
    'ебат', 'ебал', 'ебет', 'ебуч', 'ебина', 'заеб', 'наеб', 'отъеб', 'уеб',
    'долбоеб', 'долбоёб',
    'мудак', 'мудил', 'мудозв', 'мудачь',
    'гандон', 'гондон',
    'пидор', 'пидар', 'пидр', 'педик',
    'шлюх', 'сволоч', 'ублюд', 'залуп',
    'мразь', 'мрази', 'дерьм', 'говн', 'жоп',
    'сука', 'суки', 'суке', 'сукой', 'сучар',
    'huy', 'hui', 'pizd', 'blyad', 'blyat', 'ebat', 'ebal', 'mudak',
    'gandon', 'gondon', 'pidor', 'pidar', 'shluh', 'svoloch', 'ublud',
    'dolboeb', 'zalup', 'fuck', 'shit', 'bitch', 'cunt', 'whore', 'slut'
  ];

   
  const RESERVED = [
    'админ', 'администратор', 'модератор', 'дивизион', 'клуб', 'сайт',
    'система', 'поддержка', 'admin', 'moderator', 'divizion', 'club', 'site',
    'system', 'support', 'www', 'http', 'mail', 'root'
  ];

  const TRANSLIT = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e',
    'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm',
    'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
    'ф': 'f', 'х': 'h', 'ц': 'c', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ъ': '',
    'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya'
  };

  const WEAK_PASSWORDS = [
    '12345678', '123456789', '1234567890', '12345678901', '87654321',
    '11111111', '00000000', '22222222', '33333333', '12341234',
    'password', 'password1', 'password12', 'password123', 'passw0rd',
    'qwerty', 'qwerty1', 'qwerty12', 'qwerty123', 'qwerty1234',
    'qwertyui', 'qwertyuiop', 'qazwsx', 'qazwsxedc', '1q2w3e4r',
    '1qaz2wsx', 'zaq12wsx', 'abc12345', 'abcd1234', 'abc123456',
    'admin', 'admin123', 'admin1234', 'admin12345', 'administrator',
    'letmein', 'welcome', 'welcome1', 'welcome123', 'iloveyou',
    'monkey', 'dragon', 'football', 'baseball', 'sunshine', 'princess',
    'parol', 'parol123', 'пароль', 'пароль1', 'privet', 'privet123',
    'divizion', 'divizion63', 'samara', 'samara63', 'radio', 'radio123',
    'mumble', 'mumble123', 'ub4hvf', 'r4h', 'r4hab'
  ];

   
  function flat(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]/g, '');
  }

  function hasProfanity(value) {
    const text = flat(value);
    if (!text) return false;
    return BAD_ROOTS.some(function (root) {
      return text.indexOf(flat(root)) !== -1;
    });
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  

  function filterProfanity(value) {
    let text = String(value == null ? '' : value);
    BAD_ROOTS.forEach(function (root) {
      const pattern = String(root)
        .split('')
        .map(function (char) { return char === 'ё' ? '[её]' : escapeRegExp(char); })
        .join('');
      text = text.replace(new RegExp(pattern, 'giu'), function (match) {
        return '*'.repeat(Array.from(match).length);
      });
    });
    return text;
  }

  

  function key(value) {
    const text = String(value == null ? '' : value).toLowerCase().replace(/ё/g, 'е');
    let latin = '';
    for (const char of text) {
      latin += Object.prototype.hasOwnProperty.call(TRANSLIT, char) ? TRANSLIT[char] : char;
    }
    return latin.toUpperCase().replace(/[^A-Z0-9/]/g, '');
  }

  


  function checkCallsign(value) {
    const raw = String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
    if (!raw) return { ok: false, error: 'Придумайте позывной — как к вам обращаться в эфире.' };
    if (raw.length < 3) return { ok: false, error: 'Позывной слишком короткий: нужно минимум 3 буквы.' };
    if (raw.length > 24) return { ok: false, error: 'Позывной слишком длинный: не больше 24 символов.' };
    if (/[0-9]/.test(raw)) {
      return { ok: false, error: 'В клубном позывном не должно быть цифр: нужны буквы, как «Орёл» или «Ястреб».' };
    }
    if (!/^[A-Za-zА-Яа-яЁё]+(?:[ -][A-Za-zА-Яа-яЁё]+)?$/.test(raw)) {
      return { ok: false, error: 'В позывном только буквы: одно слово или два через пробел либо дефис.' };
    }
    const words = raw.split(/[ -]/);
    if (words.some(function (word) { return word.length < 2; })) {
      return { ok: false, error: 'Каждое слово в позывном — не короче двух букв.' };
    }
    if (hasProfanity(raw)) {
      return { ok: false, error: 'Такой позывной не подходит: в нём нецензурное слово. Придумайте другой.' };
    }
    const reserved = RESERVED.some(function (word) { return flat(raw) === flat(word); });
    if (reserved) {
      return { ok: false, error: 'Это служебное слово, а не позывной. Придумайте классический позывной.' };
    }
    return { ok: true, error: '', value: raw };
  }

   
  function passwordProblem(password, context) {
    const value = String(password || '');
    const info = context || {};
    if (!value) return 'Придумайте пароль.';
    if (value.length < 8) return 'Пароль должен содержать минимум 8 символов.';
    if (value.length > 72) return 'Пароль — не больше 72 символов.';
    if (/\s/.test(value)) return 'Пароль не должен содержать пробелов.';
    const lower = value.toLowerCase();
    const bare = lower.replace(/[0-9!@#$%^&*._-]+$/, '');
    if (WEAK_PASSWORDS.indexOf(lower) !== -1 ||
      (bare !== lower && WEAK_PASSWORDS.indexOf(bare) !== -1)) {
      return 'Этот пароль слишком простой и часто используется. Придумайте другой.';
    }
    if (!/[A-Za-zА-Яа-яЁё]/.test(value) || !/[0-9]/.test(value)) {
      return 'В пароле нужны буквы и хотя бы одна цифра.';
    }
    if (/^(.)\1+$/.test(value)) return 'Пароль слишком простой: нужны разные символы.';
    if (/(.)\1{3,}/.test(value)) return 'Не повторяйте один и тот же символ больше трёх раз подряд.';
    if (isSequential(lower)) return 'Пароль не должен содержать простые последовательности вроде «1234», «abcd» или «qwerty».';
    const personal = [info.login, info.email, info.callsign, info.name]
      .map(function (item) { return String(item == null ? '' : item).toLowerCase().replace(/\s+/g, ''); })
      .filter(Boolean);
    if (personal.some(function (item) { return lower === item || lower === item + '123' || lower === item + '1234'; })) {
      return 'Пароль не должен повторять логин, почту или позывной.';
    }
    if (hasProfanity(value)) return 'Пароль не должен содержать нецензурные слова.';
    return '';
  }

  function isSequential(lower) {
    const text = String(lower || '').replace(/[^a-z0-9]/g, '');
    let run = 1;
    for (let index = 1; index < text.length; index += 1) {
      const step = text.charCodeAt(index) - text.charCodeAt(index - 1);
      if (step === 1 || step === -1) {
        run += 1;
        if (run >= 5) return true;
      } else {
        run = 1;
      }
    }
    const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', '0987654321'];
    return rows.some(function (row) {
      for (let index = 0; index + 4 <= row.length; index += 1) {
        if (text.indexOf(row.slice(index, index + 4)) !== -1) return true;
      }
      return false;
    });
  }

  window.DivizionNames = {
    hasProfanity: hasProfanity,
    filterProfanity: filterProfanity,
    key: key,
    checkCallsign: checkCallsign,
    passwordProblem: passwordProblem
  };
})();
