// src/middleware.ts
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Justificatifs de congé : jamais servis en statique (passer par l'API authentifiée)
  if (pathname.startsWith('/uploads/conge')) {
    return new NextResponse('Not found', { status: 404 });
  }
  if (pathname.startsWith('/uploads/')) {
    return NextResponse.next();
  }

  // Fichiers de l'application installable (PWA)
  if (pathname === '/manifest.webmanifest' || pathname === '/sw.js' || pathname === '/offline.html') {
    return NextResponse.next();
  }

  // laisser passer les API
  if (pathname.startsWith('/api')) {
    return NextResponse.next();
  }

  // laisser passer la page d'accueil (qui est maintenant le login)
  if (pathname === '/') {
    return NextResponse.next();
  }

  // rediriger /login vers / (pour compatibilité) — ne pas matcher login-*.jpg etc.
  if (pathname === '/login' || pathname.startsWith('/login/')) {
    const url = req.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }

  // Pages internes : sans cookie de session, retour à la connexion
  // (la vérification complète du jeton et des droits se fait côté API)
  const isPublicPage =
    pathname === '/404' ||
    pathname === '/500' ||
    pathname === '/_error' ||
    pathname.startsWith('/reset') ||
    pathname.startsWith('/forgot');
  if (!isPublicPage && !req.cookies.get('authToken')?.value) {
    const url = req.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/uploads/:path*',
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml|woff2?)$).*)',
  ],
};
