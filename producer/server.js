const express = require("express");
const amqp = require("amqplib");

const app = express();

app.use(express.json());

const RABBITMQ_URL = "amqp://localhost:5672";
const QUEUE_NAME = "orders1";

let channel;

async function connectRabbitMQ() {
    const connection = await amqp.connect(RABBITMQ_URL);

    channel = await connection.createChannel();

    await channel.assertQueue(QUEUE_NAME, {
        durable: true,
    });

    console.log("Connected to RabbitMQ");
}

app.post("/orders", async (req, res) => {
    try {
        const order = {
            id: Date.now(),
            product: req.body.product,
            quantity: req.body.quantity,
        };

        channel.sendToQueue(
            QUEUE_NAME,
            Buffer.from(JSON.stringify(order)),
            {
                persistent: true,
            }
        );

        console.log("Order sent:", order);

        res.status(201).json({
            message: "Order created",
            order,
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Something went wrong",
        });
    }
});

connectRabbitMQ()
    .then(() => {
        app.listen(3000, () => {
            console.log("Server running on port 3000");
        });
    })
    .catch(console.error);