# GThrift: website

Pakistan-focused marketplace for eligible gaming items. Static HTML/CSS/JS with no build step. Seller accounts, the dashboard and the admin panel run on Supabase (free tier).

## Pages

| Page | File | Purpose |
|---|---|---|
| Home | `index.html` | Value proposition, latest listings, fee calculator |
| Browse | `listings.html` | Search + filter by game, type, price |
| Listing | `listing.html?id=…` | Item details, seller info, order/enquiry form |
| Sell | `sell.html` | Sends sellers to sign up (or a simple form if Supabase is off) |
| Seller login | `login.html` | Sign in, create account, reset password |
| Seller dashboard | `dashboard.html` | Add/edit listings, respond to purchase requests, private order chats, payment proof, order status, profile |
| Admin panel | `admin.html` | Listing review, order workflow, separate buyer/seller chats, image evidence, deal completion, CSV export |
| How it works / Fees / Rules / Contact | | Process, 8% fee, policies, contact form |

## How the marketplace runs

1. **Seller signs up** at `/login`, then adds a listing in the dashboard. It starts as *Waiting for review*.
2. **You review it** in Admin → Review queue: *Approve & publish*, or *Reject* with a note the seller sees.
3. **A buyer requests to buy** from the listing page. The seller gets an accept/decline prompt in their dashboard.
4. **Accepting creates an order automatically.** The listing is reserved and both accounts see the order. The buyer and seller each have a separate private chat with GThrift; neither participant can see the other's chat.
5. **Verify and complete the order:** seller submits the item for verification in their private chat; admin verifies it and asks the buyer to pay; buyer shares a transaction screenshot and confirms payment; admin verifies payment and delivers the item privately; buyer confirms receipt; admin records the payout and marks **Deal done**. Completed orders appear under Admin → Orders → Deals done.
6. **Admin → Export orders (CSV)** gives your transaction evidence for the traction report.

Payments and payouts are manually coordinated by GThrift; the website does not process, hold, or release money through a payment gateway. Private order chat images use a restricted Supabase Storage bucket and signed URLs.

The database enforces the rules itself, so they hold even if someone bypasses the website:
- Sellers can't approve their own listings.
- Editing a listing sends it back for review.
- Sellers never see buyers' phone numbers.
- Purchase orders are created by the database only after the listing seller accepts the buyer's request.

---

## Setup (once)

### 1. Supabase (database + logins)
1. Create a free account at https://supabase.com and click **New project**. Pick a region close to Pakistan, such as Mumbai/Singapore, and save the database password.
2. Open **SQL Editor → New query**, paste all of `supabase/schema.sql`, and click **Run**. It should say "Success".
3. Run `supabase/migrations/20261203_purchase_escrow.sql` in a new SQL Editor query to add seller acceptance, order workflow states, private order chats, and restricted image storage. For an existing deployment, apply only this migration (do not rerun the initial schema). Do not deploy this migration to production until you have reviewed and tested it.
4. Go to **Project Settings → API**, copy the **Project URL** and the **anon public** key, and paste them into `assets/js/config.js` (`supabaseUrl`, `supabaseAnonKey`).
5. Go to **Authentication → URL Configuration**:
   - **Site URL:** `https://yourdomain.com`
   - **Redirect URLs:** add `https://yourdomain.com/**`, `https://*.vercel.app/**` and `http://localhost:8000/**`
6. Optional, in **Authentication → Providers → Email**: turn **Confirm email** off if you want sellers to start listing immediately without clicking an email link. Supabase's built-in email sender is limited to a few emails per hour.
7. Make yourself admin. Sign up on your site with your email, then run this in the SQL Editor:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
   ```
   Then sign out and back in. The dashboard now shows an **Admin panel** button. Repeat for each teammate.

### 2. Other settings in `assets/js/config.js`
- `whatsappNumber`, `email`: your real contact details.
- `web3formsKey`: free at https://web3forms.com. Emails you the contact form, enquiries and new-listing alerts.
- `commissionRate`: `0.08` = 8%. It changes everywhere on the site, and new orders store the rate they were created with.

### 3. Remove the sample listings
Once Supabase is configured, the site reads listings from the database and `listings-data.js` is ignored, so the samples disappear automatically.

---

## Deploy

### GitHub → Vercel
```
git remote add origin https://github.com/<you>/gthrift.git
git push -u origin main
```
On vercel.com, go to **Add New → Project**, import the repo, set the preset to **Other** with no build command, and click **Deploy**. Every `git push` redeploys automatically.

### Connect your domain
Go to **Vercel → Project → Settings → Domains**, add `yourdomain.com`, and accept adding `www`. Then, at your domain registrar's DNS settings:

| Type | Name | Value |
|---|---|---|
| A | `@` | `76.76.21.21` |
| CNAME | `www` | `cname.vercel-dns.com` |

If Vercel shows different values, use Vercel's. Remove any old A/CNAME records on `@`/`www` (for example a parked page). Wait until Vercel shows **Valid Configuration**; HTTPS is automatic. Then update the Supabase Site URL (step 1.4) to the domain.

## Preview locally
```
python -m http.server 8000
```
Then open http://localhost:8000

Localhost deliberately disables the configured Supabase connection and uses sample listings, so previewing the site cannot write to the connected live project. To test account/order flows, configure a separate Supabase test project and use its credentials locally.
