export function isPhone(userAgent = '') {
  return /\biPhone\b|\biPod\b/i.test(userAgent) ||
    (/\bAndroid\b/i.test(userAgent) && /\bMobile\b/i.test(userAgent));
}
