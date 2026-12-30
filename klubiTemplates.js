// Only fixed translations, the campus name and a validated code enter the markup.
// No personal information or codes in the image URL, subject or preheader.
export const logo =
  'https://raw.githubusercontent.com/HomeTeamHeroes/3k-guests/0e20edf0ca1747c0eca312f318f37cad72e34eee/assets/brand/logos/klubi-email-white.png'

const locales = {
  fi: {
    join: [
      'Vahvista sähköpostisi',
      'Syötä koodi Klubi-sivulla samassa selaimessa, jossa aloitit liittymisen. Sen jälkeen voit viimeistellä jäsenyytesi.',
    ],
    login: ['Kirjaudu Klubiin', 'Syötä koodi siinä selaimessa, jossa aloitit kirjautumisen.'],
    recover: [
      'Palauta tilisi käyttö',
      'Syötä koodi siinä selaimessa, jossa pyysit tilin palautusta. Muut laitteet kirjataan ulos. Kuponkihistoriasi säilyy.',
    ],
    change: [
      'Vahvista uusi sähköpostisi',
      'Vahvista osoitteen vaihto vastaanotossa tällä koodilla. Vanhat kirjautumiset päättyvät.',
    ],
    label: 'Klubi-koodi',
    valid: 'Voimassa 10 minuuttia',
    privacy: 'Pidä koodi omana tietonasi.',
    ignore: 'Jos et pyytänyt koodia, voit jättää tämän viestin huomiotta.',
    footer: 'Automaattinen viesti',
  },
  en: {
    join: [
      'Verify your email',
      'Enter this code in the browser where you started joining Klubi. You can then finish setting up your account.',
    ],
    login: ['Sign in to Klubi', 'Enter this code in the browser where you started signing in.'],
    recover: [
      'Recover your account',
      'Enter this code in the browser where you requested recovery. Your other devices will be signed out. Your coupon history will stay in your account.',
    ],
    change: [
      'Verify your new email',
      'Use this code at reception to confirm your new email address. Your existing sessions will end.',
    ],
    label: 'Klubi code',
    valid: 'Valid for 10 minutes',
    privacy: 'Keep this code private.',
    ignore: 'If you didn’t request a code, you can ignore this email.',
    footer: 'Automated message',
  },
  sv: {
    join: [
      'Bekräfta din e-postadress',
      'Ange koden i samma webbläsare som du började registreringen i. Sedan kan du slutföra ditt medlemskap.',
    ],
    login: ['Logga in i Klubben', 'Ange koden i samma webbläsare som du började inloggningen i.'],
    recover: [
      'Återställ ditt konto',
      'Ange koden i webbläsaren där du begärde återställningen. Du loggas ut på andra enheter. Din kuponghistorik sparas.',
    ],
    change: [
      'Bekräfta din nya e-postadress',
      'Bekräfta ändringen med koden i receptionen. Dina tidigare inloggningar avslutas.',
    ],
    label: 'Klubbkod',
    valid: 'Giltig i 10 minuter',
    privacy: 'Håll koden hemlig.',
    ignore: 'Om du inte har begärt en kod kan du bortse från det här meddelandet.',
    footer: 'Automatiskt meddelande',
  },
}

export function klubiMessage({ lang, campus, email, code, intent = 'login' }) {
  const site = { pajulahti: 'Pajulahti', kisakallio: 'Kisakallio' }[campus]
  const copy = locales[lang]
  if (
    !Object.hasOwn(locales, lang) ||
    typeof site !== 'string' ||
    !['join', 'login', 'recover', 'change'].includes(intent) ||
    typeof code !== 'string' ||
    !/^\d{6}$/.test(code)
  )
    throw Error('Invalid Klubi email template input')
  const [heading, instructions] = copy[intent]
  const subject = site + ' · ' + heading
  const reminder = intent === 'change' ? copy.ignore : copy.privacy + ' ' + copy.ignore
  const text = [
    site + ' Klubi',
    heading,
    instructions,
    copy.label,
    code,
    copy.valid,
    reminder,
    'Kolmen kampuksen urheiluopisto',
  ].join('\n\n')
  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${subject}</title>
<style>
@media only screen and (max-width:480px) {
  .outer{padding:12px 8px!important}
  .pad{padding-left:22px!important;padding-right:22px!important}
  .head{padding:21px 20px!important}
  .logo{width:142px!important}
  .site{font-size:15px!important}
  .title{font-size:25px!important;line-height:30px!important}
  .digits{font-size:33px!important;letter-spacing:5px!important}
}
</style>
</head>
<body style="margin:0;padding:0;background:#eef2f6;color:#122d48;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${copy.label} · ${copy.valid}. ${copy.ignore}${'&zwnj;&nbsp;'.repeat(48)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef2f6"><tr>
<td class="outer" align="center" style="padding:36px 12px 28px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:560px;border-radius:18px;border-collapse:separate">
<tr><td class="head" bgcolor="#112f50" style="border-radius:18px 18px 0 0;padding:26px 36px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
    <td><img class="logo" src="${logo}" width="176" alt="Kolmen kampuksen urheiluopisto" style="display:block;width:176px;max-width:100%;height:auto;color:#ffffff;font:700 14px Arial,sans-serif;border:0"></td>
    <td class="site" align="right" style="color:#ffffff;font:bold 17px/23px Arial,sans-serif;padding-left:8px"><span style="font:700 11px/18px Arial,sans-serif;color:#c0d3ae;letter-spacing:2px">KLUBI</span><br>${site}</td>
  </tr></table>
</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
  <td width="46%" height="5" bgcolor="#486499" style="line-height:5px;font-size:1px">&nbsp;</td>
  <td width="30%" bgcolor="#94a67c" style="line-height:5px;font-size:1px">&nbsp;</td>
  <td bgcolor="#a18bb6" style="line-height:5px;font-size:1px">&nbsp;</td>
</tr></table></td></tr>
<tr><td class="pad" style="padding:32px 36px 0">
  <h1 class="title" style="font:bold 30px/36px Arial,sans-serif;letter-spacing:-0.6px;color:#112f50;margin:0 0 12px">${heading}</h1>
  <p style="font:16px/24px Arial,sans-serif;color:#415568;margin:0">${instructions}</p>
</td></tr>
<tr><td class="pad" style="padding:24px 36px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f0f4fb" style="border:1px solid #d5e0f0;border-radius:14px">
    <tr><td align="center" style="padding:21px 8px 19px;font:700 12px/18px Arial,sans-serif;letter-spacing:1.6px;color:#3d5885;text-transform:uppercase">${copy.label}
      <div class="digits" style="margin:6px 0 7px;font:700 40px/48px Arial,sans-serif;letter-spacing:7px;color:#112f50;white-space:nowrap;user-select:all">${code}</div>
      <span style="font:14px/20px Arial,sans-serif;text-transform:none;letter-spacing:0;color:#415568">${copy.valid}</span>
    </td></tr>
  </table>
</td></tr>
<tr><td class="pad" style="padding:0 36px 31px;border-radius:0 0 18px 18px;color:#506376;font:15px/22px Arial,sans-serif">${reminder}</td></tr>
</table>
<div style="margin-top:20px;font:13px/19px Arial,sans-serif;color:#596c80">Kolmen kampuksen urheiluopisto<br>${copy.footer} · ${site} Klubi</div>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`
  return { to: email, subject, text, html }
}
