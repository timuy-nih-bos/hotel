import { NextRequest, NextResponse } from "next/server";

const PHP_ORIGIN = "http://127.0.0.1";

function phpTarget(request: NextRequest, path: string[]): URL {
  const segments = path.join("/");
  const pathname = segments === "" || segments === "index.php"
    ? "/hotel_app/index.php"
    : `/hotel_app/${segments}`;

  const target = new URL(pathname, PHP_ORIGIN);
  target.search = request.nextUrl.search;
  return target;
}

function rewritePhpHtml(html: string): string {
  return html
    .replaceAll("index.php?", "/?")
    .replaceAll("index.php#", "/#");
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> },
) {
  const { path = [] } = await context.params;
  const target = phpTarget(request, path);
  const headers = new Headers();

  for (const name of ["cookie", "accept", "accept-language", "user-agent"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const response = await fetch(target, {
    headers,
    redirect: "manual",
    cache: "no-store",
  });

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (location) {
      const nextLocation = location.replace("index.php?", "/?");
      return NextResponse.redirect(new URL(nextLocation, request.url), {
        status: response.status,
      });
    }
  }

  const contentType = response.headers.get("content-type") ?? "text/plain";
  const content = contentType.includes("text/html")
    ? rewritePhpHtml(await response.text())
    : await response.arrayBuffer();

  const nextResponse = new NextResponse(content, {
    status: response.status,
    headers: { "content-type": contentType },
  });

  const setCookie = response.headers.get("set-cookie");
  if (setCookie) nextResponse.headers.set("set-cookie", setCookie);

  return nextResponse;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> },
) {
  const { path = [] } = await context.params;
  const target = phpTarget(request, path);
  const headers = new Headers();

  for (const name of [
    "cookie",
    "accept",
    "accept-language",
    "content-type",
    "content-length",
    "user-agent",
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const body = await request.arrayBuffer();
  const response = await fetch(target, {
    method: "POST",
    headers,
    body: body.byteLength ? body : undefined,
    redirect: "manual",
    cache: "no-store",
  });

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (location) {
      const nextLocation = location.replace("index.php?", "/?");
      const redirect = NextResponse.redirect(new URL(nextLocation, request.url), {
        status: response.status,
      });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) redirect.headers.set("set-cookie", setCookie);
      return redirect;
    }
  }

  const contentType = response.headers.get("content-type") ?? "text/plain";
  const content = contentType.includes("text/html")
    ? rewritePhpHtml(await response.text())
    : await response.arrayBuffer();

  const nextResponse = new NextResponse(content, {
    status: response.status,
    headers: { "content-type": contentType },
  });

  const setCookie = response.headers.get("set-cookie");
  if (setCookie) nextResponse.headers.set("set-cookie", setCookie);

  return nextResponse;
}
