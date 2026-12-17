# Send from a personal Outlook mailbox

An administrator can connect one outgoing mailbox for invitations, alerts, replies and other Billie notifications. Incoming Microsoft 365 mail and Supabase Auth use separate settings.

1. Register a Web application in [Microsoft Entra](https://entra.microsoft.com/) with support for personal Microsoft accounts. Set the Web redirect URI to the exact HTTPS origin in NEXT_PUBLIC_APP_URL followed by /api/outlook/callback. For Billie production use https://billie-teal.vercel.app/api/outlook/callback.
2. Configure Microsoft Graph delegated User.Read and Mail.Send. Billie requests offline_access for background delivery. Do not grant application permissions or mailbox reading access.
3. On the dedicated Billie database, run scripts/outlook-sender.sql as the schema owner. Grant only SELECT, INSERT, UPDATE and DELETE on billie.outlook_sender to the existing Billie runtime role. The runtime search path must start with billie.
4. In the production deployment set OUTLOOK_CLIENT_ID to the application ID, OUTLOOK_CLIENT_SECRET to the client secret value and OUTLOOK_SENDER to the expected primary Outlook.com address. Keep secrets out of source control and chat. Redeploy.
5. In Settings → Connections, select Connect and sign in with the expected personal mailbox. A different primary address is rejected. This switches on all configured outgoing Billie notifications. Check the existing recipient lists and schedules first.
6. Test one invitation to an approved recipient. Verify Sent Items and the receiving inbox. Graph acceptance does not prove delivery. Check for duplicates before retrying after a network timeout.

The database stores an encrypted token bundle. Reconnect after changing the client ID, secret or sender. Disconnect removes the local token bundle. Revoke access in the Microsoft account to invalidate consent. While OUTLOOK_SENDER is set, Billie never falls through to Resend, even when disconnected. With no sender selected, existing Resend settings apply.
