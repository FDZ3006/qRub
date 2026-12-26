const { test, expect, chromium } = require('@playwright/test')
const { createServer } = require('node:http')
const { readFileSync } = require('node:fs')
const { once } = require('node:events')

test('isolated browser and loopback fixture', async ({}, info) => {
  const pages = new Map([['/', 'index'], ['/done', 'done']].map(([url, name]) =>
    [url, readFileSync(`${__dirname}/fixture/${name}.html`)]))
  const requests = [], errors = []
  const server = createServer((req, res) => {
    requests.push(req.url)
    if (req.method !== 'GET' || !pages.has(req.url)) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(pages.get(req.url))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  let browser
  try {
    const origin = 'http://127.0.0.1:' + server.address().port
    browser = await chromium.launch()
    console.log('Chromium', browser.version())
    for (const [name, width, height] of [['desktop', 1920, 1080], ['mobile', 390, 844]]) {
      const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })
      try {
        await context.route('**/*', route => {
          const url = route.request().url()
          if ([origin + '/', origin + '/done'].includes(url)) return route.continue()
          errors.push(url)
          return route.abort()
        })
        const page = await context.newPage()
        const messages = []
        page.on('console', msg => (msg.type() === 'error' ? errors : messages).push(msg.text()))
        page.on('pageerror', err => errors.push(err.message))
        page.on('requestfailed', req => errors.push(req.url()))
        await page.goto(origin)
        await expect(page.locator('form')).toHaveCSS('flex-direction', width < 520 ? 'column' : 'row')
        await page.getByLabel('Sample text').fill('Delta 42')
        await page.getByRole('button').click()
        await expect(page.locator('output')).toHaveText('Delta 42')
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
        const png = await page.screenshot({ path: info.outputPath(name + '.png') })
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height])
        await page.getByRole('link').click()
        await expect(page).toHaveURL(origin + '/done')
        await expect(page.getByRole('heading')).toHaveText('Complete')
        expect(messages).toContain('displayed')
      } finally {
        await context.close()
      }
    }
  } finally {
    try { await browser?.close() } finally {
      await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()))
    }
  }
  expect(server.listening).toBe(false)
  expect(browser.isConnected()).toBe(false)
  expect(errors).toEqual([])
  expect(requests).toEqual(['/', '/done', '/', '/done'])
})
