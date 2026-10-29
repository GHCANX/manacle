<?php

namespace Tests\Feature;

use Tests\TestCase;

class BandPortalTest extends TestCase
{
    public function test_band_homepage_is_successful(): void
    {
        $response = $this->get('/');

        $response->assertStatus(200);
        $response->assertSee('MANACLE');
        $response->assertSee('No Fear to Persevere');
        $response->assertSee('Tour Tickets');
        $response->assertSeeText('Booking & Press', false);
    }

    public function test_booking_contact_form_validation(): void
    {
        $response = $this->post('/contact', []);

        $response->assertSessionHasErrors(['name', 'email', 'inquiry_type', 'message']);
    }

    public function test_booking_contact_form_submission_succeeds(): void
    {
        $payload = [
            'name' => 'Wacken Promoter',
            'email' => 'booking@wacken.example',
            'organization' => 'Wacken Open Air',
            'inquiry_type' => 'booking',
            'message' => 'We would love to invite Manacle to perform at our festival main stage next summer!',
        ];

        $response = $this->from('/')->post('/contact', $payload);

        $response->assertSessionHasNoErrors();
        $response->assertRedirect('/#contact');
        $response->assertSessionHas('status');
    }
}
