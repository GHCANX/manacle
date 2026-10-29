<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" class="scroll-smooth">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="Official website of MANACLE — Traditional Heavy & Speed Metal. Tour dates, discography, music videos, and official booking.">
    <meta property="og:title" content="MANACLE | Official Heavy Metal Portal">
    <meta property="og:description" content="High-octane traditional heavy metal forged in speed, raw steel, and soaring vocals.">
    <meta property="og:type" content="website">

    <title>@yield('title', 'MANACLE | Official Heavy Metal')</title>

    <!-- Preconnect Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>

    @vite(['resources/css/app.css', 'resources/js/app.js'])
</head>
<body class="metal-mesh-bg min-h-screen flex flex-col justify-between">
    <!-- Header / Navigation -->
    <header class="sticky top-0 z-50 backdrop-blur-md bg-metal-950/85 border-b border-metal-800/80">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
            <a href="{{ route('home') }}" class="group flex items-center space-x-3">
                <span class="text-3xl font-black font-heading tracking-widest text-white group-hover:text-red-500 transition-colors">
                    MANACLE
                </span>
                <span class="text-xs uppercase tracking-widest px-2 py-0.5 rounded border border-red-900/60 bg-red-950/40 text-red-400 hidden sm:inline-block">
                    HEAVY METAL
                </span>
            </a>

            <nav class="hidden md:flex items-center space-x-8 text-sm font-semibold uppercase tracking-wider text-neutral-300">
                <a href="#about" class="hover:text-red-400 transition-colors">Bio</a>
                <a href="#discography" class="hover:text-red-400 transition-colors">Discography</a>
                <a href="#tour" class="hover:text-red-400 transition-colors">Tour Dates</a>
                <a href="#contact" class="hover:text-red-400 transition-colors">Booking & Press</a>
            </nav>

            <div class="flex items-center space-x-4">
                <a href="#tour" class="inline-flex items-center px-4 py-2 border border-red-600/70 hover:border-red-500 bg-red-600/10 hover:bg-red-600 hover:text-white text-red-400 text-xs font-bold uppercase tracking-widest rounded transition-all duration-200">
                    Tour Tickets
                </a>
            </div>
        </div>
    </header>

    <!-- Main Content -->
    <main class="flex-grow">
        @yield('content')
    </main>

    <!-- Footer -->
    <footer class="bg-metal-900/90 border-t border-metal-800 py-12 mt-20">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <div class="text-2xl font-black font-heading text-neutral-300 tracking-widest mb-4">
                MANACLE
            </div>
            <p class="text-xs uppercase tracking-widest text-neutral-500 mb-6">
                Speed & Traditional Heavy Metal &bull; Toronto, Canada
            </p>
            <div class="flex justify-center space-x-6 text-sm text-neutral-400 mb-8">
                <a href="https://manaclemetal.bandcamp.com" target="_blank" rel="noopener" class="hover:text-red-400 transition-colors">Bandcamp</a>
                <a href="https://open.spotify.com" target="_blank" rel="noopener" class="hover:text-red-400 transition-colors">Spotify</a>
                <a href="https://youtube.com" target="_blank" rel="noopener" class="hover:text-red-400 transition-colors">YouTube</a>
                <a href="https://instagram.com" target="_blank" rel="noopener" class="hover:text-red-400 transition-colors">Instagram</a>
                <a href="https://facebook.com" target="_blank" rel="noopener" class="hover:text-red-400 transition-colors">Facebook</a>
            </div>
            <p class="text-xs text-neutral-600">
                &copy; {{ date('Y') }} MANACLE. All rights reserved. Powered by Laravel 11 on Cloudflare Edge.
            </p>
        </div>
    </footer>
</body>
</html>
