const amqp = require("amqplib");

const RABBITMQ_URL = "amqp://localhost:5672";
const QUEUE_NAME = "orders1";

async function startWorker() {
    const connection = await amqp.connect(RABBITMQ_URL);

    const channel = await connection.createChannel();

    await channel.assertQueue(QUEUE_NAME, {
        durable: true,
    });

    console.log("Worker connected to RabbitMQ");
    console.log("Waiting for orders...");

    channel.consume(QUEUE_NAME, async (message) => {

        if (!message) {
            return;
        }

        try {
            const order = JSON.parse(
                message.content.toString()
            );

            console.log("Received order:", order);

            // Simulate processing
            await processOrder(order);

            // Tell RabbitMQ processing succeeded
            channel.ack(message);

        } catch (error) {

            console.error("Processing failed:", error);

            // Message আবার queue-তে যাবে
            channel.nack(message, false, true);
        }
    });
}

async function processOrder(order) {

    console.log(
        `Processing order ${order.id}...`
    );

    await new Promise((resolve) => {
        setTimeout(resolve, 7000);
    });

    console.log(
        `Order ${order.id} processed successfully`
    );
}

startWorker().catch(console.error);