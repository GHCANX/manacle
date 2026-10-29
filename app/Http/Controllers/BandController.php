<?php

namespace App\Http\Controllers;

use App\Services\BandDataService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class BandController extends Controller
{
    public function __construct(
        protected BandDataService $bandDataService
    ) {}

    /**
     * Display the main band portal.
     */
    public function index()
    {
        $identity = $this->bandDataService->getIdentity();
        $discography = $this->bandDataService->getDiscography();
        $tourDates = $this->bandDataService->getTourDates();

        return view('band.index', compact('identity', 'discography', 'tourDates'));
    }

    /**
     * Handle booking & contact submissions.
     */
    public function submitContact(Request $request)
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:150'],
            'organization' => ['nullable', 'string', 'max:150'],
            'inquiry_type' => ['required', 'in:booking,press,general,merch'],
            'message' => ['required', 'string', 'min:10', 'max:3000'],
        ]);

        // In production this triggers a notification / email dispatch to BOOKING_RECIPIENT_EMAIL
        Log::info('Booking/Contact inquiry received for Manacle', [
            'name' => $validated['name'],
            'email' => $validated['email'],
            'type' => $validated['inquiry_type'],
            'organization' => $validated['organization'] ?? 'N/A',
        ]);

        $target = rtrim(url()->previous(), '/') . '/#contact';

        return redirect()->to($target)
            ->with('status', 'Inquiry received. The band and management will be in touch shortly.');
    }
}
