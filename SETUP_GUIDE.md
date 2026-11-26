# AuraKart Studio — Going Live (Zero-Investment Setup)

Your workflow:
1. Customers browse, customize, and place orders on your website (`AKS-A001+`).
2. For **Describe Your Design** requests, you upload a sample mockup in the **Owner Dashboard**.
3. The customer approves the mockup in **My Orders**.
4. You manually place the approved order in **Printrove** and update the order status (`Printing` -> `Shipped` -> `Delivered`).

## Connect Live Database (Free Tier via Supabase)
1. Create a free project at **supabase.com**.
2. Open **SQL Editor** in Supabase and run the entire `supabase_setup.sql` file.
3. In **Storage**, create a public bucket named `aurakart-designs` (for customer uploads & your sample proofs).
4. In **Project Settings -> API**, copy your **Project URL** and **anon public key** into `js/supabase-config.js`.
5. To make your account the **Owner**, sign up on the site once, then in Supabase **Table Editor -> profiles**, change your `role` from `customer` to `owner`.
6. Deploy this folder for free on **Netlify Drop**, **Vercel**, or **GitHub Pages**.
