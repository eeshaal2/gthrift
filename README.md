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
| Seller dashboard | `dashboard.html` | Add/edit/withdraw listings, image upload, review status, enquiries, orders, earnings, profile |
| Admin panel | `admin.html` | Review queue, enquiries → orders, order status, all listings, sellers, revenue stats, CSV export |
| How it works / Fees / Rules / Contact | | Process, 8% fee, policies, contact form |

## How the marketplace runs

1. **Seller signs up** at `/login`, then adds a listing in the dashboard. It starts as *Waiting for review*.
2. **You review it** in Admin → Review queue: *Approve & publish*, or *Reject* with a note the seller sees.
3. **A buyer sends an enquiry** from the listing page. It appears in Admin → Enquiries with the buyer's WhatsApp, and in the seller's dashboard without the buyer's number.
4. **You click *Create order*.** The listing becomes *Reserved*, and the order gets an ID like `ORD-0001`.
5. **You update the order status**: awaiting payment → paid → delivered → **completed**. On *completed* the listing is marked sold, the 8% commission is counted, and the seller sees their payout.
6. **Admin → Export orders (CSV)** gives your transaction evidence for the traction report.

The database enforces the rules itself, so they hold even if someone bypasses the website:
- Sellers can't approve their own listings.
- Editing a listing sends it back for review.
- Sellers never see buyers' phone numbers.
- Only admins can create orders.

---

## Setup (once)

### 1. Supabase (database + logins)
1. Create a free account at https://supabase.com and click **New project**. Pick a region close to Pakistan, such as Mumbai/Singapore, and save the database password.
2. Open **SQL Editor → New query**, paste all of `supabase/schema.sql`, and click **Run**. It should say "Success".
3. Go to **Project Settings → API**, copy the **Project URL** and the **anon public** key, and paste them into `assets/js/config.js` (`supabaseUrl`, `supabaseAnonKey`).
4. Go to **Authentication → URL Configuration**:
   - **Site URL:** `https://yourdomain.com`
   - **Redirect URLs:** add `https://yourdomain.com/**`, `https://*.vercel.app/**` and `http://localhost:8000/**`
5. Optional, in **Authentication → Providers → Email**: turn **Confirm email** off if you want sellers to start listing immediately without clicking an email link. Supabase's built-in email sender is limited to a few emails per hour.
6. Make yourself admin. Sign up on your site with your email, then run this in the SQL Editor:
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
