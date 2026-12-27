// Run: node tests/native_logic_test.mjs — 0.101.0 Android helpers.
import { siteUrlFor, SITE } from '../app/js/native.js';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
ok(siteUrlFor('../privacy.html') === `${SITE}privacy.html`, 'privacy');
ok(siteUrlFor('../privacy.html#ads') === `${SITE}privacy.html#ads`, 'keeps the #part');
ok(siteUrlFor('../display/') === `${SITE}display/`, 'display');
ok(siteUrlFor('#/money') === '' && siteUrlFor('https://example.com') === '' && siteUrlFor('') === '' && siteUrlFor(null) === '', 'in-app and outside links untouched');
ok(siteUrlFor('../javascript:alert(1)') === '', 'no script links');
console.log(`native_logic: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
