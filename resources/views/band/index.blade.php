@extends('layouts.app')

@section('title', 'MANACLE | Traditional Heavy Metal & Speed Metal')

@section('content')
    <!-- Hero & Identity Section -->
    <section class="relative min-h-[85vh] flex items-center justify-center border-b border-metal-800/60 overflow-hidden">
        <div class="absolute inset-0 bg-gradient-to-b from-metal-950/40 via-metal-950/80 to-metal-950 z-10"></div>
        
        <!-- Ambient lighting elements -->
        <div class="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-red-600/20 rounded-full blur-[120px] pointer-events-none"></div>

        <div class="relative z-20 max-w-5xl mx-auto px-4 text-center py-20">
            <span class="inline-block py-1 px-4 mb-6 rounded-full border border-red-500/40 bg-red-950/60 text-red-400 text-xs font-bold tracking-widest uppercase">
                Traditional Heavy Metal &bull; Speed &bull; High Octane
            </span>
            <h1 class="text-6xl sm:text-7xl md:text-8xl font-black tracking-tight text-white mb-6 text-glow">
                MANACLE
            </h1>
            <p class="text-lg sm:text-xl text-neutral-300 max-w-2xl mx-auto mb-10 leading-relaxed font-light">
                {{ $identity['tagline'] }}
            </p>

            <!-- Action buttons -->
            <div class="flex flex-wrap items-center justify-center gap-4 mb-14">
                <a href="#tour" class="px-8 py-3.5 bg-red-600 hover:bg-red-500 text-white font-bold uppercase tracking-widest text-sm rounded shadow-crimson hover:shadow-crimson-lg transition-all duration-300">
                    Live Shows & Tickets
                </a>
                <a href="#discography" class="px-8 py-3.5 bg-metal-900/90 hover:bg-metal-800 border border-neutral-700 hover:border-neutral-500 text-neutral-200 font-bold uppercase tracking-widest text-sm rounded transition-all duration-300">
                    Discography
                </a>
                <a href="{{ $identity['socials']['bandcamp'] }}" target="_blank" rel="noopener" class="px-8 py-3.5 bg-metal-900/90 hover:bg-teal-900/50 border border-teal-600/50 hover:border-teal-400 text-teal-300 font-bold uppercase tracking-widest text-sm rounded transition-all duration-300">
                    Bandcamp Merch
                </a>
            </div>

            <!-- Streaming Platforms -->
            <div class="flex flex-wrap items-center justify-center gap-6 text-xs uppercase tracking-widest text-neutral-400">
                <span class="text-neutral-500">Listen on:</span>
                <a href="{{ $identity['socials']['spotify'] }}" target="_blank" rel="noopener" class="hover:text-green-400 transition-colors">Spotify</a>
                <span class="text-neutral-700">&bull;</span>
                <a href="{{ $identity['socials']['bandcamp'] }}" target="_blank" rel="noopener" class="hover:text-cyan-400 transition-colors">Bandcamp</a>
                <span class="text-neutral-700">&bull;</span>
                <a href="{{ $identity['socials']['youtube'] }}" target="_blank" rel="noopener" class="hover:text-red-400 transition-colors">YouTube</a>
                <span class="text-neutral-700">&bull;</span>
                <a href="{{ $identity['socials']['instagram'] }}" target="_blank" rel="noopener" class="hover:text-pink-400 transition-colors">Instagram</a>
            </div>
        </div>
    </section>

    <!-- Bio / Band Members Section -->
    <section id="about" class="py-24 border-b border-metal-800/80 bg-metal-900/30">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="text-center max-w-3xl mx-auto mb-16">
                <h2 class="text-3xl sm:text-4xl font-extrabold text-white mb-4">The Band</h2>
                <div class="w-16 h-1 bg-red-600 mx-auto mb-6"></div>
                <p class="text-neutral-300 text-base sm:text-lg leading-relaxed">
                    {{ $identity['bio'] }}
                </p>
            </div>

            <!-- Band Lineup Grid -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                @foreach($identity['members'] as $member)
                    <div class="bg-metal-900/80 border border-metal-800 hover:border-red-900/60 p-6 rounded-lg text-center transition-all duration-300 hover:-translate-y-1">
                        <div class="w-16 h-16 rounded-full bg-metal-800 border border-neutral-700 flex items-center justify-center mx-auto mb-4 text-red-500">
                            <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"/>
                            </svg>
                        </div>
                        <h3 class="text-lg font-bold text-white mb-1">{{ $member['name'] }}</h3>
                        <p class="text-xs uppercase tracking-wider text-red-400 font-semibold">{{ $member['role'] }}</p>
                    </div>
                @endforeach
            </div>
        </div>
    </section>

    <!-- Tour Dates / Live Shows Section -->
    <section id="tour" class="py-24 border-b border-metal-800/80">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex flex-col md:flex-row md:items-end justify-between mb-12">
                <div>
                    <h2 class="text-3xl sm:text-4xl font-extrabold text-white mb-2">Live Assault</h2>
                    <p class="text-neutral-400 text-sm uppercase tracking-widest">Upcoming Tour Dates & Festival Appearances</p>
                </div>
                <div class="mt-4 md:mt-0">
                    <span class="inline-flex items-center text-xs text-neutral-400 bg-metal-900 px-3 py-1.5 rounded border border-metal-800">
                        <span class="w-2 h-2 rounded-full bg-emerald-500 mr-2 animate-pulse"></span>
                        Booking Available for {{ date('Y') }}/{{ date('Y') + 1 }}
                    </span>
                </div>
            </div>

            <!-- Tour Dates Table/List -->
            <div class="bg-metal-900/60 border border-metal-800 rounded-lg overflow-hidden divide-y divide-metal-800/60">
                @foreach($tourDates as $show)
                    <div class="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-metal-800/40 transition-colors">
                        <div class="flex items-center space-x-6">
                            <div class="w-24 flex-shrink-0 text-left">
                                <span class="block text-red-500 font-mono font-bold text-sm">{{ $show['display_date'] }}</span>
                            </div>
                            <div>
                                <h3 class="text-lg font-bold text-white">{{ $show['venue'] }}</h3>
                                <p class="text-sm text-neutral-400">{{ $show['city'] }}, {{ $show['country'] }}</p>
                            </div>
                        </div>

                        <div class="flex items-center space-x-4 self-end sm:self-center">
                            @if($show['status'] === 'Upcoming')
                                <span class="px-2.5 py-1 text-xs font-semibold rounded bg-neutral-800 text-neutral-300 border border-neutral-700">Upcoming</span>
                            @elseif($show['status'] === 'Selling Fast')
                                <span class="px-2.5 py-1 text-xs font-semibold rounded bg-amber-950/80 text-amber-400 border border-amber-800">Selling Fast</span>
                            @else
                                <span class="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-950/80 text-emerald-400 border border-emerald-800">Confirmed</span>
                            @endif

                            @if($show['ticket_url'])
                                <a href="{{ $show['ticket_url'] }}" target="_blank" rel="noopener" class="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase tracking-wider rounded transition-colors">
                                    Tickets
                                </a>
                            @endif

                            @if($show['rsvp_url'])
                                <a href="{{ $show['rsvp_url'] }}" target="_blank" rel="noopener" class="px-3 py-2 bg-metal-800 hover:bg-metal-700 text-neutral-300 text-xs font-semibold uppercase tracking-wider rounded border border-metal-700 transition-colors">
                                    RSVP
                                </a>
                            @endif
                        </div>
                    </div>
                @endforeach
            </div>
        </div>
    </section>

    <!-- Discography & Media Section -->
    <section id="discography" class="py-24 border-b border-metal-800/80 bg-metal-900/30">
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="text-center max-w-3xl mx-auto mb-16">
                <h2 class="text-3xl sm:text-4xl font-extrabold text-white mb-4">Discography</h2>
                <div class="w-16 h-1 bg-red-600 mx-auto mb-6"></div>
                <p class="text-neutral-400 text-sm uppercase tracking-widest">
                    Studio Albums, EPs & Archival Recordings
                </p>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                @foreach($discography as $release)
                    <div class="bg-metal-900/90 border border-metal-800 rounded-lg overflow-hidden flex flex-col justify-between hover:border-red-900/80 transition-all duration-300">
                        <!-- Simulated Artwork Header -->
                        <div class="relative h-64 bg-metal-800 border-b border-metal-800 flex items-center justify-center p-6 text-center overflow-hidden group">
                            <div class="absolute inset-0 bg-gradient-to-t from-metal-950 via-transparent to-transparent opacity-80 z-10"></div>
                            <div class="relative z-20">
                                <span class="text-5xl font-black font-heading text-neutral-600 group-hover:text-red-500/80 transition-colors">
                                    {{ $release['year'] }}
                                </span>
                                <h4 class="text-xl font-bold text-white mt-2">{{ $release['title'] }}</h4>
                                <span class="text-xs uppercase tracking-widest text-red-400">{{ $release['type'] }} &bull; {{ $release['label'] }}</span>
                            </div>
                        </div>

                        <!-- Tracklist and Info -->
                        <div class="p-6 flex-grow">
                            <h4 class="text-xs font-bold uppercase tracking-widest text-neutral-400 mb-3">Tracklist</h4>
                            <ul class="text-sm text-neutral-300 divide-y divide-metal-800/60 mb-6">
                                @foreach($release['tracks'] as $track)
                                    <li class="py-1.5 flex justify-between text-xs">
                                        <span class="text-neutral-400"><strong class="text-red-500">{{ $track['number'] }}</strong> {{ $track['title'] }}</span>
                                        <span class="text-neutral-500 font-mono">{{ $track['duration'] }}</span>
                                    </li>
                                @endforeach
                            </ul>
                        </div>

                        <!-- Footer Links -->
                        <div class="p-4 bg-metal-950/70 border-t border-metal-800/80 flex items-center justify-between text-xs">
                            <div class="space-x-3">
                                @if(isset($release['links']['bandcamp']))
                                    <a href="{{ $release['links']['bandcamp'] }}" target="_blank" rel="noopener" class="text-cyan-400 hover:underline">Bandcamp</a>
                                @endif
                                @if(isset($release['links']['spotify']))
                                    <a href="{{ $release['links']['spotify'] }}" target="_blank" rel="noopener" class="text-green-400 hover:underline">Spotify</a>
                                @endif
                            </div>
                            <span class="text-neutral-500 font-mono text-xs">{{ $release['year'] }}</span>
                        </div>
                    </div>
                @endforeach
            </div>
        </div>
    </section>

    <!-- Contact & Booking Section -->
    <section id="contact" class="py-24">
        <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="text-center mb-12">
                <h2 class="text-3xl sm:text-4xl font-extrabold text-white mb-4">Booking & Press</h2>
                <div class="w-16 h-1 bg-red-600 mx-auto mb-6"></div>
                <p class="text-neutral-400 text-sm max-w-xl mx-auto">
                    For festival bookings, venue tour dates, press interviews, or label inquiries, submit the form below or download our electronic press kit.
                </p>
                <div class="mt-6">
                    <a href="{{ $identity['epk_url'] }}" download class="inline-flex items-center text-xs font-bold tracking-widest uppercase text-red-400 hover:text-red-300 border border-red-900/60 bg-red-950/30 px-4 py-2 rounded transition-colors">
                        <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
                        </svg>
                        Download Press Kit (EPK)
                    </a>
                </div>
            </div>

            <!-- Notification Alerts -->
            @if(session('status'))
                <div class="mb-8 p-4 rounded bg-emerald-950/80 border border-emerald-700 text-emerald-200 text-sm text-center">
                    {{ session('status') }}
                </div>
            @endif

            @if($errors->any())
                <div class="mb-8 p-4 rounded bg-red-950/80 border border-red-700 text-red-200 text-sm">
                    <ul class="list-disc list-inside">
                        @foreach($errors->all() as $error)
                            <li>{{ $error }}</li>
                        @endforeach
                    </ul>
                </div>
            @endif

            <!-- Booking Form -->
            <form action="{{ route('contact.submit') }}" method="POST" class="bg-metal-900/70 border border-metal-800 p-8 rounded-lg shadow-xl">
                @csrf
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
                    <div>
                        <label for="name" class="block text-xs font-bold uppercase tracking-wider text-neutral-300 mb-2">Name / Contact Person *</label>
                        <input type="text" id="name" name="name" value="{{ old('name') }}" required
                               class="w-full bg-metal-950 border border-metal-800 focus:border-red-500 focus:ring-1 focus:ring-red-500 rounded px-4 py-2.5 text-sm text-white placeholder-neutral-600 outline-none transition-colors"
                               placeholder="e.g. John Doe">
                    </div>
                    <div>
                        <label for="email" class="block text-xs font-bold uppercase tracking-wider text-neutral-300 mb-2">Email Address *</label>
                        <input type="email" id="email" name="email" value="{{ old('email') }}" required
                               class="w-full bg-metal-950 border border-metal-800 focus:border-red-500 focus:ring-1 focus:ring-red-500 rounded px-4 py-2.5 text-sm text-white placeholder-neutral-600 outline-none transition-colors"
                               placeholder="promoter@venue.com">
                    </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
                    <div>
                        <label for="organization" class="block text-xs font-bold uppercase tracking-wider text-neutral-300 mb-2">Venue / Festival / Publication</label>
                        <input type="text" id="organization" name="organization" value="{{ old('organization') }}"
                               class="w-full bg-metal-950 border border-metal-800 focus:border-red-500 focus:ring-1 focus:ring-red-500 rounded px-4 py-2.5 text-sm text-white placeholder-neutral-600 outline-none transition-colors"
                               placeholder="e.g. Keep It True Festival">
                    </div>
                    <div>
                        <label for="inquiry_type" class="block text-xs font-bold uppercase tracking-wider text-neutral-300 mb-2">Inquiry Type *</label>
                        <select id="inquiry_type" name="inquiry_type" required
                                class="w-full bg-metal-950 border border-metal-800 focus:border-red-500 focus:ring-1 focus:ring-red-500 rounded px-4 py-2.5 text-sm text-white outline-none transition-colors">
                            <option value="booking" {{ old('inquiry_type') == 'booking' ? 'selected' : '' }}>Live Booking / Festival</option>
                            <option value="press" {{ old('inquiry_type') == 'press' ? 'selected' : '' }}>Press / Interview / Media</option>
                            <option value="merch" {{ old('inquiry_type') == 'merch' ? 'selected' : '' }}>Merchandise / Distribution</option>
                            <option value="general" {{ old('inquiry_type') == 'general' ? 'selected' : '' }}>General Inquiry</option>
                        </select>
                    </div>
                </div>

                <div class="mb-8">
                    <label for="message" class="block text-xs font-bold uppercase tracking-wider text-neutral-300 mb-2">Message & Details *</label>
                    <textarea id="message" name="message" rows="5" required
                              class="w-full bg-metal-950 border border-metal-800 focus:border-red-500 focus:ring-1 focus:ring-red-500 rounded px-4 py-2.5 text-sm text-white placeholder-neutral-600 outline-none transition-colors"
                              placeholder="Include date proposals, venue capacity, compensation details, or interview topic...">{{ old('message') }}</textarea>
                </div>

                <div class="text-right">
                    <button type="submit" class="px-8 py-3.5 bg-red-600 hover:bg-red-500 text-white font-bold uppercase tracking-widest text-xs rounded shadow-crimson hover:shadow-crimson-lg transition-all duration-300">
                        Dispatch Inquiry
                    </button>
                </div>
            </form>
        </div>
    </section>
@endsection
