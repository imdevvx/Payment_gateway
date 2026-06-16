require('dotenv').config();

const cors = require('cors');
const express = require('express');
const mongoose = require('mongoose');

const Stripe = require('stripe') // npm i stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const app = express();

app.use(cors());


app.post(
    'webhook',

    // express.raw({ type: 'application/json' }) give stripe the original request body without this stripe can't verify signature
    express.raw({ type: 'application/json' }),
    async (req, res) => {

        // signature -> Stripe sends: stripe-signature: abcxyz... in the request headers.
        const sig = req.headers['stripe-signature'];

        try {
            // verify event -> This checks did stripe send this? if Y: event object returned if N: throws error
            const event = stripe.webhooks.constructEvent(
                req.body,
                sig,
                process.env.WEBHOOK_SECRET
            )
            /*
            A event looks something like this -:
            {
            id: "evt_123456",
            type: "checkout.session.completed",

            data: {
                object: {
                    id: "cs_test_abc123",
                    amount_total: 5000,
                    currency: "usd",
                    payment_status: "paid",
                    customer_email: "john@example.com"
                }
              }
            }
            */

            // event type: output: Event: checkout.session.completed
            console.log('Event:', event.type)

            // if checkout.session.completed
            if (event.type === 'checkout.session.completed') {

                const session = event.data.object;

                console.log('Payment Successful!');
                console.log('Session ID:', session.id);
                console.log('Amount:', session.amount_total);
            }
        }
        catch (error) {
            res.status(500).json({ error: error.message })
        }
    })


app.use(express.json());

app.get('/', (req, res) => {
    res.status(200).json({
        msg: 'Payment gateway server is listening...'
    })
})

// checkout session route -> When the user clicks this frontend does -> fetch('http://localhost:5000/create-checkout-session')
app.post('/create-checkout-session', async (req, res) => {

    try {
        const { product } = req.body;
        /*
        product: {
        name: 'P name',
        image: 'https://example.com/shirt_img'
        price: integer
        }
        */

        // Creating a Stripe checkout session -> We're telling stripe 'Create a payment page for this product'
        const session = await stripe.checkout.sessions.create({

            // Allowed payment methods -:
            payment_method_types: ['card'], // ["card", "paypal"]....

            // What is bieng sold -:
            line_items: [
                {
                    // product price data -> Describes the product stripe should display
                    price_data: {
                        currency: 'usd',
                        product_data: {
                            name: product.name,
                            images: [product.image],
                        },

                        unit_amount: product.price * 100,
                        /*
                        Stripe expects the smallest currency unit
                        for USD $1 = 100¢ (cents)
                        so 50 * 100 = 5000¢ (cents)
                        which stripe interprets as $50.00
                        */
                    },
                    quantity: 1, // Buy one Product (Say Nike shoes)
                }
            ],
            /*
            Later when we build a cart, we'll probably so something like -:
            line_items: cartItems.map(item => ({
                price_data: {
                    currency: "usd",
                    product_data: {
                        name: item.name
                        },
                        unit_amount: item.price * 100
                        },
                        quantity: item.quantity
                        }))
                        */

            // Payment Mode -:
            mode: 'payment', // one time payment; stripe has different modes like => mode:'subscription';

            // If payment succeed then Stripe -> Redirect user -> success.html -:
            success_url: `${process.env.CLIENT_URL}/Frontend/success.html`,

            // If payment fails, cancel -:
            cancel_url: `${process.env.CLIENT_URL}/Frontend/cancel.html`
        })

        // Stripe returns session and Bacckend send { url: "https://checkout.stripe.com/..." } to frontend then frontend does window.location.href = data.url;
        res.status(200).json({ url: session.url })
        /*
        Session looks something like this -:
        {
            id: "cs_test_xxx",
            url: "https://checkout.stripe.com/..."
        }
        */
    }
    catch (error) {
        res.status(200).json({ error: error.message })
    }
})

/*
Stripe generates: 
Checkout page
Session ID
Payment tracking
Success URL
Cancel URL and returns a session object.

Thus this entire route (Base_url/create-checkout-session) has only one responsibility:
Create a Stripe Checkout Session

Flow:
User clicks Buy
      ↓
Frontend sends product
      ↓
Backend creates Stripe Session
      ↓
Stripe returns Checkout URL
      ↓
Backend sends URL to frontend
      ↓
Frontend redirects user
      ↓
Stripe Payment Page
*/

// Connect DB
const connectDB = async () => {
    try {
        const response = await mongoose.connect(process.env.MONGO_URL);
        console.log('Connected to database');

        app.listen(process.env.PORT || 5000, () => {
            console.log(`Server is listening on PORT ${process.env.PORT}`)
        })
    }
    catch (error) {
        console.log('Database connection failed', error)
    }
}

connectDB()