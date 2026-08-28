const amqp = require("amqplib");

const RABBITMQ_URL = "amqp://localhost:5672";

const EXCHANGE_NAME = "order_exchange";

const QUEUE_NAME = "inventory_queue";

async function start() {

    const connection = await amqp.connect(
        RABBITMQ_URL
    );

    const channel = await connection.createChannel();

    await channel.assertExchange(
        EXCHANGE_NAME,
        "direct",
        {
            durable: true,
        }
    );

    await channel.assertQueue(
        QUEUE_NAME,
        {
            durable: true,
        }
    );

    await channel.bindQueue(
        QUEUE_NAME,
        EXCHANGE_NAME,
        "order.created"
    );

    console.log(
        "Inventory worker waiting..."
    );

    channel.consume(
        QUEUE_NAME,
        async (message) => {

            if (!message) return;

            try {

                const order = JSON.parse(
                    message.content.toString()
                );

                console.log(
                    "Updating inventory:",
                    order.id
                );

                await updateInventory(order);

                channel.ack(message);

            } catch (error) {

                console.error(error);

                channel.nack(
                    message,
                    false,
                    true
                );
            }
        }
    );
}

async function updateInventory(order) {

    await new Promise(resolve =>
        setTimeout(resolve, 1500)
    );

    console.log(
        `Inventory updated for order ${order.id}`
    );
}

start().catch(console.error);