const mongoose = require('mongoose');

const OrderSchema = new mongoose.Schema({

    stripeSessionId: {
        type: String,
        required: true
    },

    productName: {
        type: String,
        required: true
    },

    amount: {
        type: Number,
        required: true
    },

    paymentStatus: {
        type: String,
        default: 'paid'
    }

}, { timestamps: true });

module.exports = mongoose.model('Order', OrderSchema);