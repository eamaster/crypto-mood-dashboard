# Crypto Mood Dashboard

A SvelteKit market dashboard and Cloudflare Worker for paper trading and pattern practice. The dashboard and technical analysis page read the same exchange candles, Wilder RSI, moving averages, Bollinger bands, patterns and weighted signal. News and Workers AI are optional inputs. The portfolio uses virtual USDT with a USD parity assumption.

The Worker serves the app and its cookie-authenticated API from one origin. The GitHub Pages build remains available for public market views and opens the Worker for guest actions.

See [deployment](DEPLOYMENT.md) for setup and [development](DEVELOPER.md) for architecture and verification.
