require('dotenv').config();

const cors = require('cors');
const express = require('express');
const mongoose = require('mongoose');
const Order = require('./models/order.model.js')

const Stripe = require('stripe') // npm i stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const app = express();

app.use(cors());

app.post(
    '/webhook',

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
            /*
            We will get multiple console.logs -:
            Event: charge.succeeded
            Event: payment_intent.succeeded
            Event: payment_intent.created
            Event: checkout.session.completed
            Session ID: cs_test_a12BMRkrtkTL8VZsdbnrccrm3ww4WRV1DOlPbdx5WNv2LRwcArtkRC65ja
            Amount: 2000
            Product Name:  Red T-shirt
            Product Price:  20
            Payment Successful!
            Order saved!
            Event: charge.updated

            Because Stripe sends multiple webhook events for a single payment.
            We only wrote: console.log('Event:', event.type) once;
            But our webhook is called multiple times
            */

            // if checkout.session.completed
            if (event.type === 'checkout.session.completed') {

                const session = event.data.object;

                console.log('Session ID:', session.id);
                console.log('Amount:', session.amount_total);
                console.log('Product Name: ', session.metadata.productName);
                console.log('Product Price: ', session.metadata.productPrice);
                console.log('Payment Successful!');

                const existing = await Order.findOne({
                    stripeSessionId: session.id
                });

                if (!existing) {
                    await Order.create({
                        stripeSessionId: session.id,
                        productName: session.metadata.productName,
                        amount: session.amount_total / 100,
                        paymentStatus: 'paid'
                    });
                    console.log('Order saved!');
                }
                else{
                    console.log('Order already exists')
                }
            }
            res.sendStatus(200);
        }
        catch (error) {
            console.log('Webhook Error:', error)
            res.status(500).json({ error: error.message })
        }
    })
/* Stripe automatically calls this route when a payment is made */


app.use(express.json());

app.get('/', (req, res) => {
    res.status(200).json({
        msg: 'Payment gateway server is listening...'
    })
})

app.get('/orders', async (req, res) => {
    const orders = await Order.find();
    res.status(200).json({ orders: orders })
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

            metadata: {
                productName: product.name,
                productPrice: product.price
            },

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
        res.status(500).json({ error: error.message })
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

/*
To test this code -:
Terminal 2: stripe listen --forward-to localhost:5000/webhook
            copy the web secret key paste in .env
Terminal 1: (Restart the server) npm run dev

In postman -:
post request on http://localhost:5000/create-checkout-session
Body -> raw -> json
{
    "product": {
        "name": "Red T-shirt",
        "image": "https://example.com/images/shirt.jpg",
        "price": 20
    }
}

Copy the url and search in new tab to open stripe payment page
fill fake details and click pay

Boom! success :) -> check console tab for more info.
*/