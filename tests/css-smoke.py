"""Optional layout checks after npm run build. Requires Python Playwright and Chromium."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

assets = Path(__file__).resolve().parents[1] / "client" / "dist" / "assets"
styles = "\n".join(file.read_text(encoding="utf-8") for file in sorted(assets.glob("*.css")))
assert styles, "Run npm run build first"
card = """
<a class="story-link theme-event" href="#">
  <article class="story-card"><div class="story-cover"><span class="story-type">Event</span></div>
  <div class="story-copy"><h3>Event guide</h3><p>New arrivals</p></div></article>
</a>
"""
html = """<!doctype html><html data-theme="dark"><head>
<meta name="viewport" content="width=device-width,initial-scale=1"><style>""" + styles + """</style></head>
<body><header class="site-header"><div class="nav-shell">
<a class="brand" href="#">MS Gaming</a>
<nav class="desktop-nav"><a>Home</a><button class="nav-trigger">PUBG</button></nav>
<div class="nav-actions"><button class="icon-action mobile-trigger">☰</button></div></div></header>
<main class="editorial-shell"><section class="directory-heading">
<h1>Gaming phones</h1></section><button class="btn btn-primary">Explore</button>
<div class="game-loader"><span class="load-meter"></span>Loading</div>
<div class="editorial-grid">""" + card * 3 + "</div></main></body></html>"

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
    page = browser.new_page()
    page.set_content(html)
    for theme in ("light", "dark"):
        page.evaluate("theme => document.documentElement.dataset.theme=theme", theme)
        for width in (320, 375, 768, 1024, 1440):
            page.set_viewport_size({"width": width, "height": 900})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (theme, width)
            assert page.locator(".mobile-trigger").is_visible() != page.locator(".desktop-nav").is_visible()
            assert page.locator(".story-card").first.is_visible()
            assert page.locator(".btn-primary").bounding_box()["height"] >= 40
    page.emulate_media(reduced_motion="reduce")
    assert page.evaluate("""() => {
      const meter = getComputedStyle(document.querySelector('.load-meter'), '::after')
      return meter.animationName === 'none' || parseFloat(meter.animationDuration) < 0.1
    }""")
    browser.close()
    print("Passed two themes, five widths, navigation and reduced motion")
