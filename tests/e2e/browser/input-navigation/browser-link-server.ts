import { createServer, type Server } from 'node:http'

const DESTINATION_PAGES: Record<string, string> = {
  '/destination': 'Linked destination',
  '/modifier-destination': 'Modifier destination'
}

function sourcePage(origin: string): string {
  return `<!doctype html><html><head><title>Source page</title></head><body>
    <a id="external-link" href="${origin}/destination" target="_blank">Open destination</a>
    <a id="modifier-link" href="${origin}/modifier-destination">Open with modifier</a>
  </body></html>`
}

async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  )
}

function listeningPort(server: Server): number {
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Browser link server is not listening on a TCP port')
  }
  return address.port
}

/** A local page whose links open new tabs: a plain target=_blank link and a modifier-click link. */
export async function startBrowserLinkServer(): Promise<{
  sourceUrl: string
  close: () => Promise<void>
}> {
  const server = createServer((request, response) => {
    const origin = `http://127.0.0.1:${listeningPort(server)}`
    const pathname = new URL(request.url ?? '/', origin).pathname
    const title = DESTINATION_PAGES[pathname]
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(
      title
        ? `<!doctype html><html><head><title>${title}</title></head><body>${title}</body></html>`
        : sourcePage(origin)
    )
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    sourceUrl: `http://127.0.0.1:${listeningPort(server)}/source`,
    close: () => closeServer(server)
  }
}
