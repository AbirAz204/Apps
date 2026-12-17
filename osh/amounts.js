const ungroup = value => String(value ?? '').replaceAll(',', '');
const validGrouping = value => !value.includes(',') || /^-?\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(value);
const priorValues = new WeakMap();

export function formatAmountInput(value, regroup = false) {
 if (typeof value === 'number' && Number.isFinite(value)) value = value.toFixed(Number.isInteger(value) ? 0 : 2);
 if (!regroup && !validGrouping(String(value ?? ''))) return value;
 const raw = ungroup(value);
 if (!/^-?\d*(?:\.\d*)?$/.test(raw)) return value;
 const [whole, fraction] = raw.split('.');
 const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
 return fraction === undefined ? grouped : grouped + '.' + fraction;
}

export function parseAmountInput(value, min = 1) {
 if (!validGrouping(String(value ?? ''))) throw Error('יש להשתמש בפסיקים לאלפים ובנקודה לאגורות');
 const match = /^(-?)(\d*)(?:\.(\d{0,2}))?$/.exec(ungroup(value));
 if (!match || !(match[2] || match[3])) throw Error('יש להזין סכום עם עד שתי ספרות אחרי הנקודה');
 const [, sign, whole, fraction = ''] = match;
 const minor = (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * (sign ? -1 : 1);
 if (!Number.isSafeInteger(minor) || minor < min || minor > 1e11) throw Error('יש להזין סכום תקין');
 return minor || 0;
}

export function groupAmountField(input, incremental = false) {
 const { value, selectionStart, selectionEnd, selectionDirection } = input;
 const regroup = incremental && validGrouping(priorValues.get(input) ?? input.defaultValue);
 const formatted = formatAmountInput(value, regroup);
 priorValues.set(input, formatted);
 if (formatted === value) return;
 const position = index => {
  const logicalOffset = ungroup(value.slice(0, index)).length;
  let count = 0, cursor = 0;
  while (cursor < formatted.length && count < logicalOffset) {
   if (formatted[cursor] !== ',') count++;
   cursor++;
  }
  return cursor;
 };
 input.value = formatted;
 input.setSelectionRange(position(selectionStart), position(selectionEnd), selectionDirection);
}

export function deleteAcrossAmountSeparator(event, input) {
 if (!event.cancelable || input.selectionStart !== input.selectionEnd || !validGrouping(input.value)) return;
 const cursor = input.selectionStart, value = input.value;
 const backward = event.inputType === 'deleteContentBackward' && value[cursor - 1] === ',';
 const forward = event.inputType === 'deleteContentForward' && value[cursor] === ',';
 if (!backward && !forward) return;
 event.preventDefault();
 const start = backward ? cursor - 2 : cursor;
 const end = backward ? cursor : cursor + 2;
 input.setRangeText('', start, end, 'start');
 groupAmountField(input, true);
 input.dispatchEvent(new Event('input', { bubbles:true }));
}
