// Supabase Edge Function template for dispatching Super Admin Email 2FA codes
// and SMS unauthorized-device alerts using server-side provider credentials.
// Deploy with: supabase functions deploy security-notify

interface SecurityNotifyPayload {
  channel: 'Email' | 'SMS'
  to: string
  subject: string
  body: string
  eventType: string
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// @ts-expect-error Deno global available in Supabase Edge runtime
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const payload = (await req.json()) as SecurityNotifyPayload
    if (!payload?.channel || !payload?.to || !payload?.body) {
      return new Response(JSON.stringify({ error: 'Invalid notification payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (payload.channel === 'Email') {
      // @ts-expect-error Deno.env available in Supabase Edge runtime
      const resendApiKey = Deno.env.get('RESEND_API_KEY')
      // @ts-expect-error Deno.env available in Supabase Edge runtime
      const fromEmail = Deno.env.get('SECURITY_FROM_EMAIL') || 'security@srisaisakthilab.com'

      if (!resendApiKey) {
        return new Response(JSON.stringify({ error: 'Email provider secret not configured' }), {
          status: 501,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [payload.to],
          subject: payload.subject,
          text: payload.body,
        }),
      })

      return new Response(JSON.stringify({ ok: resp.ok }), {
        status: resp.ok ? 200 : 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Normal SMS Alert via Twilio / carrier gateway
    // @ts-expect-error Deno.env available in Supabase Edge runtime
    const twilioSid = Deno.env.get('TWILIO_ACCOUNT_SID')
    // @ts-expect-error Deno.env available in Supabase Edge runtime
    const twilioToken = Deno.env.get('TWILIO_AUTH_TOKEN')
    // @ts-expect-error Deno.env available in Supabase Edge runtime
    const twilioFrom = Deno.env.get('TWILIO_FROM_NUMBER')

    if (!twilioSid || !twilioToken || !twilioFrom) {
      return new Response(JSON.stringify({ error: 'SMS gateway secrets not configured' }), {
        status: 501,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const form = new URLSearchParams({
      To: payload.to,
      From: twilioFrom,
      Body: payload.body,
    })

    const smsResp = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(`${twilioSid}:${twilioToken}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      }
    )

    return new Response(JSON.stringify({ ok: smsResp.ok }), {
      status: smsResp.ok ? 200 : 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
