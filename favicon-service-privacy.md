---
title: "Favicon service privacy: what an icon request reveals"
description: What a favicon service learns from each icon request, what Bitwarden, 1Password and DuckDuckGo did about it, and how to show icons without leaking domains.
date: 2026-12-27
banner: A periscope with a big glass eye peeks out of a mailbox on a night street
---

# Favicon service privacy: what an icon request reveals

Every request to a favicon service carries a domain your user cares about, together with their IP address and the time. One request says little, but a page of 200 saved logins or bookmarks can send the whole list at once. To keep that list private, fetch icons through your own server, or show only icons you already have.

## What a favicon service learns about your users

Take a bookmark app at `app.example.com` that loads icons from another company with a plain `<img>`:

| Sent with the request | What it tells the service |
|---|---|
| The domain in the URL | A site the user saved, visits or got mail from |
| IP address | Roughly where they are, and which requests belong together |
| `Referer` | Which app they use. By default browsers send [the origin, without the path](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy) |
| Cookies | Who they are, if the service has set cookies before and the browser allows them here |
| `User-Agent` | Browser and system |
| Time | When the list was opened, or a new entry was added |

HTTPS hides the domain in the URL from the network, but not from the service or its CDN.

The list itself can identify a person. In a [Mozilla study of about 52,000 Firefox users](https://www.usenix.org/conference/soups2020/presentation/bird), 99% of the browsing profiles were unique, and most stayed unique when cut down to 100 top sites. That study used visits, not bookmarks or logins, but an icon service receives the same kind of data.

## Where icon requests hurt most

- **Password managers.** The vault is encrypted, and the icon requests list the sites in it.
- **Bookmark and history views.** Opening the page can send every domain on it.
- **Mail.** The sender chooses the domain. If the reader's device fetches the icon from a domain made for one recipient, the sender learns that the message was opened, and from which IP address.
- **Link previews.** The same problem in chats. In 2020 researchers [found two apps](https://mysk.blog/2020/10/25/link-previews/) where seeing a message with a link was enough to reveal the reader's IP address to the linked server.
- **Dashboards.** Names such as `payroll.corp.example` go to an outsider, who cannot even return an icon for them.

## What Bitwarden, 1Password and DuckDuckGo do

### Bitwarden

Bitwarden's help page says icon requests ["leak" otherwise protected information](https://bitwarden.com/help/website-icons/) to its servers and CDN. It also says that its icon endpoints log nothing about them, and that users have to take its word for it. The public code can [log a warning with the domain](https://github.com/bitwarden/server/blob/main/src/Icons/Controllers/IconsController.cs), without an IP address, when it finds no icon. We cannot see whether the hosted service keeps such messages. Icons can be turned off in every app.

In July 2026 its open source icon server [gained a lookup through Google](https://github.com/bitwarden/server/pull/7951), which runs before the site itself is asked. In the code this is [on by default](https://github.com/bitwarden/server/blob/main/src/Icons/appsettings.json) and [off for self-hosted servers](https://github.com/bitwarden/server/blob/main/src/Icons/appsettings.SelfHosted.json). Google then sees the domain and Bitwarden's address, not the user's.

The hosted service appears to use it. On 27 December 2026 we asked both `icons.bitwarden.net` and Google for the icons of nine sites and got identical PNG files, byte for byte. At least four of those sites publish their favicon as ICO, so the PNG was made elsewhere. This is our conclusion from the outside, not a statement by Bitwarden. On that day the help page did not mention the lookup.

### 1Password

1Password states that icon requests are ["not completely anonymous"](https://support.1password.com/rich-icons-privacy/). Its CDN receives the IP address, the domain and the user agent, and 1Password cannot control what the CDN does with them. Its own log keeps only the domain or software title. The page also warns that downloaded icons are not encrypted on the device, so anyone with access to it can see which sites are saved. Rich icons can be turned off too.

### DuckDuckGo

In July 2019 a user reported that DuckDuckGo's Android browser [sent visited domains to its icon server](https://github.com/duckduckgo/Android/issues/527). The company answered that the service was anonymous, and the report was closed. A year later it reached Hacker News, and the CEO [promised to move the work into the app](https://news.ycombinator.com/item?id=23711597). He said that no personal information had been collected, but that doing it locally was safer. The change [started rolling out](https://github.com/duckduckgo/Android/issues/527#issuecomment-653210967) the same day.

For a browser, fetching from the site is the right answer: the user is already connected to it. DuckDuckGo's search results [still use its icon server](https://duckduckgo.com/duckduckgo-help-pages/privacy/favicons), which spares users a connection to every site listed.

### Signal

Signal's link previews, introduced in 2019, solve a similar problem. The sender's app fetches the page [through a proxy that Signal runs](https://signal.org/blog/i-link-therefore-i-am/), with encryption that ends at the website. The website does not see the user's IP address, and Signal does not see the full link. The recipient fetches nothing. For icons this would help less: a proxy has to know which host to connect to, and here the host is the secret.

## How to load favicons without leaking domains

![Five ways to load an icon and what each party sees. Direct: the website sees the user's IP address. Icon service: the service sees the user's IP address and the domain. Your proxy: your server sees both, the icon service sees the domain and your server's IP address. Your own fetcher: your server sees both, the website sees only your server. Stored icons: nobody outside the device sees anything.](images/favicon-service-privacy-who-sees-what.svg)

| Option | What still leaks | Good for |
|---|---|---|
| Direct from the site | User's IP address, to every site in the list | Browsers, for the page already open |
| Icon service | Everything in the first table | Public pages, where the list is no secret |
| Proxy on your server | The domain and your server's address, to the service; everything, to you | Web apps with accounts |
| Your own fetcher | Your server's address, to the site; everything, to you | Teams, intranets |
| Stored icons only | Nothing at lookup time | Vaults, mail |

### If you call an icon service directly

Remove what the service does not need:

```html
<img src="https://icons.example.net/github.com" width="16" height="16" alt=""
     referrerpolicy="no-referrer">
```

This drops the `Referer`. The IP address and the domain remain. An image request also [includes cookies](https://html.spec.whatwg.org/multipage/urls-and-fetching.html#create-a-potential-cors-request) as far as browser rules allow.

Adding `crossorigin="anonymous"` leaves the cookies out, but it has a price. The browser then [sends an `Origin` header](https://fetch.spec.whatwg.org/#origin-header) with your app's address, whatever the referrer policy says. Use it only if the service sets cookies and your app's address is no secret.

It also needs a service that answers with `Access-Control-Allow-Origin`. On 27 December 2026 icon.horse, Vemetric and favicons.page sent that header. Google and DuckDuckGo did not, so by the CORS rules their icons fail to load with this attribute.

### A proxy on your own server

This nginx setup hides your users from the service. It drops their headers, keeps no access log for icons, and shares one cache between all users:

```nginx
proxy_cache_path /var/cache/nginx/icons keys_zone=icons:10m max_size=200m inactive=30d;

server {
  listen 80;

  location /icons/ {
    access_log off;
    proxy_pass https://icons.example.net/;
    proxy_ssl_server_name on;
    proxy_ssl_verify on;
    proxy_ssl_verify_depth 3;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
    proxy_pass_request_headers off;
    proxy_set_header User-Agent "icon-proxy";
    proxy_cache icons;
    proxy_cache_valid 200 7d;
    proxy_ignore_headers Set-Cookie;
    proxy_hide_header Set-Cookie;
  }
}
```

Serve it over HTTPS, or the network between your users and the server sees every domain. The certificate path is the one on Debian and Ubuntu. nginx [does not check the service's certificate](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_ssl_verify) unless told to.

We ran these settings with nginx 1.31.11 against a test server. `Cookie`, `Referer`, `Origin` and `Accept-Language` did not arrive, and a second request came from the cache.

Four things can undo the gain:

- **Redirects.** nginx hands them to the browser, which then contacts the third party itself. [Google's `s2/favicons` address](./google-favicon-api.md) answers with one.
- **The error log.** When the service was down, nginx wrote the client's IP address and the requested domain there.
- **The cache folder.** Each cached file contains the requested address in plain text, but not who asked.
- **One user.** If only you use the server, its address stands for you.

Vaultwarden shows the redirect problem in a setting: with an external `ICON_SERVICE` it [answers with a redirect](https://github.com/dani-garcia/vaultwarden/blob/main/.env.template), so the user's device contacts that service. Its default, `internal`, does not. linkding downloads icons on the server, but [from Google by default](https://linkding.link/options/#ld_favicon_provider).

### Your own favicon fetcher

A [self-hosted favicon service](./self-hosted-favicon-services.md) removes the third party. Websites then see your server's address, and your DNS resolver sees the domains. Fetching addresses that users type in has its own risk, [SSRF](./favicon-ssrf.md).

A shared cache also answers questions. Anyone who can reach the server may test whether an icon is already stored, and so whether somebody there uses that site. Vaultwarden's settings file warns about this. On a small server, put the icons behind the login.

### Private mode: stored icons only

The strictest choice makes no request when a list is opened. Ship icons for popular sites with the app, and draw a letter for the rest. Vaultwarden has the server version of this: `DISABLE_ICON_DOWNLOAD=true` serves the icons it has and fetches no new ones. Set `ICON_CACHE_TTL=0` with it, or the stored icons expire.

For mail, where strangers choose the domain, also reduce subdomains to the main domain and do not fetch newly registered domains.

### Would k-anonymity work for favicons?

Have I Been Pwned lets a client check a password by sending [the first five characters of its hash](https://haveibeenpwned.com/API/v3#SearchingPwnedPasswordsByRange). The client gets every match for that prefix and compares locally. A favicon service could do the same with domains. A quick search found none that does.

The arithmetic is possible. A million domains in 65,536 groups (four hex characters) gives about 15 icons per answer. The protection is weaker than it looks:

- If a group holds one famous site and 14 obscure ones, the guess is easy.
- A list of 50 bookmarks sends 50 prefixes with one IP address, and that set can still be recognizable.
- An outsider can tell groups apart by the size of the answer, unless answers are padded.

[Oblivious HTTP](https://www.rfc-editor.org/rfc/rfc9458.html) splits the knowledge instead: a relay sees the IP address, and the service sees the domain. It helps only if two independent parties run them.

## What favicons.page logs

favicons.page is ours, so read this as critically as the rest. [Its privacy page](https://favicons.page/docs/security/privacy) says that raw IP addresses are never logged or stored, that `Referer` is not read, and that websites receive no `Referer` and no cookies. The limits:

- **Domains do reach the log.** By default the server writes [one line per fetch](https://github.com/peleda-app/favicons/blob/main/src/app.rs) with the domain, the result and the duration, but no IP address. Answers from the cache write none.
- **Cloudflare stands in front of the public service.** It sees IP addresses, domains and times, whatever our code does.
- **Subdomains are fetched by default.** For mail, change [two settings](https://favicons.page/docs/self-hosting/configuration#for-mail-and-other-private-uses).
- **[Private requests](https://favicons.page/docs/api/private) hide the lookup from the website, not from us.** They read only the cache. The answer also shows whether a domain is cached.
- **You cannot check a public server from outside.** You can read the code, where [passing domains to other providers](https://favicons.page/docs/self-hosting/configuration#upstream-providers) is off by default, and run it yourself. The public service has it on: for a site that gives it no icon, it [asks Vemetric or DuckDuckGo](./favicon-api-comparison.md).

## Questions to ask any favicon service

1. Are IP address and domain ever stored in the same log line, and for how long?
2. Which CDN is in front, and what does it keep?
3. Does the service pass domains on to Google or another provider?
4. Does it answer directly, or redirect the browser elsewhere?
5. Can your users turn icons off?
