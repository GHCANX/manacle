<?php

namespace App\Services;

class BandDataService
{
    /**
     * Get identity & bio.
     */
    public function getIdentity(): array
    {
        return [
            'name' => 'MANACLE',
            'genre' => 'Traditional Heavy Metal / Speed Metal',
            'origin' => 'Toronto, Ontario, Canada',
            'tagline' => 'High-octane traditional heavy metal forged in speed, raw steel, and soaring vocals.',
            'bio' => 'Forged in the underground crucible of speed and traditional heavy metal, MANACLE delivers razor-sharp twin guitar harmonies, relentless rhythm sections, and soaring siren-call vocals. Drawing inspiration from the golden era of NWOBHM and late-80s speed metal titans, the band crafts anthemic tracks dedicated to freedom, nocturnal excess, and the indomitable spirit of heavy metal.',
            'socials' => [
                'bandcamp' => 'https://manaclemetal.bandcamp.com',
                'spotify' => 'https://open.spotify.com/artist/manacle',
                'youtube' => 'https://youtube.com/@manaclemetal',
                'instagram' => 'https://instagram.com/manaclemetal',
                'facebook' => 'https://facebook.com/manaclemetal',
            ],
            'members' => [
                ['name' => 'Inti Paredes', 'role' => 'Lead Vocals'],
                ['name' => 'Torin Johnson', 'role' => 'Lead & Rhythm Guitars'],
                ['name' => 'Nick G.', 'role' => 'Bass Guitar & Backing Vocals'],
                ['name' => 'Colm L.', 'role' => 'Drums & Percussion'],
            ],
            'epk_url' => '/downloads/manacle-electronic-press-kit.pdf',
        ];
    }

    /**
     * Get releases / discography.
     */
    public function getDiscography(): array
    {
        return [
            [
                'id' => 'no-fear-to-preserve',
                'title' => 'No Fear to Persevere',
                'type' => 'Full-Length Album',
                'year' => '2018',
                'label' => 'No Remorse Records',
                'artwork' => '/images/discography/no-fear-to-persevere.jpg',
                'links' => [
                    'bandcamp' => 'https://manaclemetal.bandcamp.com/album/no-fear-to-persevere',
                    'spotify' => 'https://open.spotify.com/album/manacle-no-fear',
                    'apple' => 'https://music.apple.com/album/no-fear-to-persevere',
                ],
                'embed_type' => 'bandcamp',
                'embed_url' => 'https://bandcamp.com/EmbeddedPlayer/album=3049182348/size=large/bgcol=181818/linkcol=e63946/tracklist=false/transparent=true/',
                'tracks' => [
                    ['number' => '01', 'title' => 'Fight for Your Life', 'duration' => '4:15'],
                    ['number' => '02', 'title' => 'Tear the Walls Down', 'duration' => '3:48'],
                    ['number' => '03', 'title' => 'Live Fast, Die Free', 'duration' => '4:02'],
                    ['number' => '04', 'title' => 'Stand Tall', 'duration' => '5:12'],
                    ['number' => '05', 'title' => 'Witches Hollow', 'duration' => '4:30'],
                    ['number' => '06', 'title' => 'Journey\'s End', 'duration' => '6:04'],
                ],
            ],
            [
                'id' => 'blade-of-the-night',
                'title' => 'Blade of the Night',
                'type' => 'EP',
                'year' => '2023',
                'label' => 'Underground Power Records',
                'artwork' => '/images/discography/blade-of-the-night.jpg',
                'links' => [
                    'bandcamp' => 'https://manaclemetal.bandcamp.com/album/blade-of-the-night',
                    'spotify' => 'https://open.spotify.com/album/manacle-blade',
                ],
                'embed_type' => 'youtube',
                'embed_url' => 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
                'tracks' => [
                    ['number' => '01', 'title' => 'Nightstalker', 'duration' => '3:55'],
                    ['number' => '02', 'title' => 'Steel Chains', 'duration' => '4:21'],
                    ['number' => '03', 'title' => 'Over the Abyss', 'duration' => '5:04'],
                ],
            ],
            [
                'id' => 'demo-2015',
                'title' => 'Manacle (Demo)',
                'type' => 'Demo',
                'year' => '2015',
                'label' => 'Self-Released',
                'artwork' => '/images/discography/demo-2015.jpg',
                'links' => [
                    'bandcamp' => 'https://manaclemetal.bandcamp.com/album/demo-2015',
                ],
                'embed_type' => null,
                'embed_url' => null,
                'tracks' => [
                    ['number' => '01', 'title' => 'Heavy Metal Victory', 'duration' => '3:30'],
                    ['number' => '02', 'title' => 'Speed Assault', 'duration' => '3:45'],
                ],
            ],
        ];
    }

    /**
     * Get tour dates.
     */
    public function getTourDates(): array
    {
        return [
            [
                'date' => '2026-11-14',
                'display_date' => 'NOV 14, 2026',
                'venue' => 'Hard Luck Bar',
                'city' => 'Toronto, ON',
                'country' => 'Canada',
                'status' => 'Upcoming',
                'ticket_url' => 'https://ticketweb.ca',
                'rsvp_url' => 'https://facebook.com/events/12345678',
            ],
            [
                'date' => '2026-11-28',
                'display_date' => 'NOV 28, 2026',
                'venue' => 'Reggies Rock Club',
                'city' => 'Chicago, IL',
                'country' => 'USA',
                'status' => 'Upcoming',
                'ticket_url' => 'https://reggieslive.com',
                'rsvp_url' => 'https://facebook.com/events/12345679',
            ],
            [
                'date' => '2026-12-05',
                'display_date' => 'DEC 05, 2026',
                'venue' => 'Saint Vitus Bar',
                'city' => 'Brooklyn, NY',
                'country' => 'USA',
                'status' => 'Selling Fast',
                'ticket_url' => 'https://dice.fm',
                'rsvp_url' => 'https://facebook.com/events/12345680',
            ],
            [
                'date' => '2027-04-18',
                'display_date' => 'APR 18, 2027',
                'venue' => 'Keep It True Festival',
                'city' => 'Lauda-Königshofen',
                'country' => 'Germany',
                'status' => 'Confirmed',
                'ticket_url' => 'https://keep-it-true.de',
                'rsvp_url' => 'https://facebook.com/events/keepittrue2027',
            ],
            [
                'date' => '2027-05-02',
                'display_date' => 'MAY 02, 2027',
                'venue' => 'The Underworld',
                'city' => 'London',
                'country' => 'United Kingdom',
                'status' => 'Upcoming',
                'ticket_url' => 'https://theunderworldcamden.co.uk',
                'rsvp_url' => null,
            ],
        ];
    }
}
