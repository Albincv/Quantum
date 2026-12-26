// Phone numbers are kept as they were typed at sign-up, so one number can be written in
// several ways: +91 90000 00000, 90000 00000, 090000 00000. These match them up.

const normPhone = (value) => String(value || '').replace(/[^\d+]/g, '');

/** The digits WhatsApp needs: with the country code, and nothing else. Ten digits are an Indian mobile without its 91. */
function whatsappNumber(value) {
  const digits = normPhone(value).replace(/\D/g, '').replace(/^0+/, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

/** Every way the same number may be in the database. */
function phoneForms(value) {
  const typed = normPhone(value);
  const number = whatsappNumber(value);
  if (number.length < 11) return [typed];
  const forms = [typed, `+${number}`, number, `00${number}`];
  if (/^91\d{10}$/.test(number)) forms.push(number.slice(2), `0${number.slice(2)}`);
  return [...new Set(forms)];
}

module.exports = { normPhone, whatsappNumber, phoneForms };
