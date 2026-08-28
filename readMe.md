হ্যাঁ। এখন **next step** হিসেবে আমরা RabbitMQ-এর সবচেয়ে গুরুত্বপূর্ণ অংশে যাব:

> **Exchange → Routing Key → Queue**

এটা বুঝলে তুমি basic `sendToQueue()` থেকে **real-world RabbitMQ architecture**-এ যেতে পারবে।

---

# Step 5 — Exchange কী?

এখন পর্যন্ত আমরা করছিলাম:

```text
Producer
   ↓
Queue
   ↓
Consumer
```

কিন্তু production application-এ সাধারণত:

```text
Producer
   ↓
Exchange
   ↓
Queue
   ↓
Consumer
```

### Exchange-এর কাজ কী?

Exchange নিজে message store করে না।

তার কাজ হলো:

> **কোন message কোন queue-তে যাবে সেটা decide করা।**

ধরো তোমার application-এ order তৈরি হয়েছে:

```json
{
  "orderId": 101,
  "product": "iPhone"
}
```

তুমি চাইছো:

```text
Order Created
      ↓
    Exchange
    /      \
   ↓        ↓
Email      Inventory
Queue       Queue
```

তাহলে একই event থেকে দুইটা service কাজ করতে পারবে।

---

# Step 6 — Exchange তৈরি করি

আমাদের `producer/server.js` পরিবর্তন করি।

আগের:

```js
channel.sendToQueue(
    QUEUE_NAME,
    Buffer.from(JSON.stringify(order))
);
```

এর পরিবর্তে:

```js
const EXCHANGE_NAME = "order_exchange";

await channel.assertExchange(EXCHANGE_NAME, "direct", {
    durable: true,
});
```

এখানে:

```js
await channel.assertExchange(
    EXCHANGE_NAME,
    "direct",
    {
        durable: true,
    }
);
```

মানে:

```text
RabbitMQ
   │
   └── order_exchange
```

নামে একটি exchange নিশ্চিত করো।

---

# Step 7 — `direct` কী?

এখানে:

```js
"direct"
```

হলো exchange-এর type।

RabbitMQ-তে বিভিন্ন ধরনের exchange আছে:

```text
direct
fanout
topic
headers
```

এখন আমরা **direct exchange** শিখব।

Direct exchange:

> **routing key-এর exact match দেখে message queue-তে পাঠায়।**

---

# Step 8 — Queue তৈরি করি

ধরো আমাদের দুটি queue:

```text
email_queue
inventory_queue
```

Code:

```js
await channel.assertQueue("email_queue", {
    durable: true,
});

await channel.assertQueue("inventory_queue", {
    durable: true,
});
```

এখন RabbitMQ:

```text
RabbitMQ
│
├── order_exchange
│
├── email_queue
│
└── inventory_queue
```

---

# Step 9 — Binding

এখন সবচেয়ে গুরুত্বপূর্ণ concept:

> **Binding exchange এবং queue-এর মধ্যে connection তৈরি করে।**

```js
await channel.bindQueue(
    "email_queue",
    EXCHANGE_NAME,
    "order.created"
);
```

এর মানে:

```text
order_exchange
      │
      │ routing key = order.created
      ↓
email_queue
```

আর inventory:

```js
await channel.bindQueue(
    "inventory_queue",
    EXCHANGE_NAME,
    "order.created"
);
```

তাহলে:

```text
                    order_exchange
                         │
                  routing key:
                   order.created
                    /          \
                   ↓            ↓
             email_queue   inventory_queue
```

---

# Step 10 — এখন message পাঠাব

আগে আমরা করেছিলাম:

```js
channel.sendToQueue(...)
```

এখন করব:

```js
channel.publish(
    EXCHANGE_NAME,
    "order.created",
    Buffer.from(JSON.stringify(order)),
    {
        persistent: true,
    }
);
```

এখানে:

```text
EXCHANGE_NAME
      ↓
কোন exchange?

"order.created"
      ↓
Routing key

Buffer.from(...)
      ↓
Message

persistent: true
      ↓
Persistent message
```

---

# Full Producer

এখন পুরো producer:

```js
const express = require("express");
const amqp = require("amqplib");

const app = express();

app.use(express.json());

const RABBITMQ_URL = "amqp://localhost:5672";

const EXCHANGE_NAME = "order_exchange";

const EMAIL_QUEUE = "email_queue";
const INVENTORY_QUEUE = "inventory_queue";

let channel;

async function connectRabbitMQ() {

    const connection = await amqp.connect(
        RABBITMQ_URL
    );

    channel = await connection.createChannel();

    // Exchange
    await channel.assertExchange(
        EXCHANGE_NAME,
        "direct",
        {
            durable: true,
        }
    );

    // Email queue
    await channel.assertQueue(
        EMAIL_QUEUE,
        {
            durable: true,
        }
    );

    // Inventory queue
    await channel.assertQueue(
        INVENTORY_QUEUE,
        {
            durable: true,
        }
    );

    // Bind queues
    await channel.bindQueue(
        EMAIL_QUEUE,
        EXCHANGE_NAME,
        "order.created"
    );

    await channel.bindQueue(
        INVENTORY_QUEUE,
        EXCHANGE_NAME,
        "order.created"
    );

    console.log("RabbitMQ connected");
}

app.post("/orders", async (req, res) => {

    const order = {
        id: Date.now(),
        product: req.body.product,
        quantity: req.body.quantity,
    };

    channel.publish(
        EXCHANGE_NAME,
        "order.created",
        Buffer.from(
            JSON.stringify(order)
        ),
        {
            persistent: true,
        }
    );

    console.log("Order published:", order);

    res.status(201).json({
        message: "Order created",
        order,
    });
});

connectRabbitMQ()
    .then(() => {

        app.listen(3000, () => {
            console.log(
                "Server running on port 3000"
            );
        });

    })
    .catch(console.error);
```

---

# Step 11 — Email Consumer

`consumer/email-worker.js`

```js
const amqp = require("amqplib");

const RABBITMQ_URL = "amqp://localhost:5672";

const EXCHANGE_NAME = "order_exchange";

const QUEUE_NAME = "email_queue";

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
        "Email worker waiting..."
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
                    "Sending email for order:",
                    order.id
                );

                await sendEmail(order);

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

async function sendEmail(order) {

    await new Promise(resolve =>
        setTimeout(resolve, 1000)
    );

    console.log(
        `Email sent for order ${order.id}`
    );
}

start().catch(console.error);
```

---

# Step 12 — Inventory Consumer

`consumer/inventory-worker.js`

```js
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
```

---

# এখন পুরো flow

User:

```text
POST /orders
```

↓

Producer:

```text
Order Service
```

↓

Exchange:

```text
order_exchange
```

↓

Routing key:

```text
order.created
```

↓

দুটি queue:

```text
             order_exchange
                    │
             order.created
               /          \
              ↓            ↓
       email_queue    inventory_queue
              ↓            ↓
       Email Worker   Inventory Worker
```

অর্থাৎ **একটা message দুইটা queue-তে যাবে।**

---

# খুব গুরুত্বপূর্ণ: Queue কেন দুইটা?

ধরো আমরা একটা queue ব্যবহার করতাম:

```text
order_exchange
      ↓
orders_queue
      ↓
Worker
```

তাহলে একাধিক consumer থাকলে message distribution হতে পারে:

```text
Message 1 → Worker A
Message 2 → Worker B
```

এটা useful যখন workers একই ধরনের কাজ করে।

কিন্তু আমাদের ক্ষেত্রে:

```text
Email
Inventory
```

দুইটা **আলাদা কাজ**।

তাই আলাদা queue:

```text
email_queue
inventory_queue
```

এবং একই event দুই জায়গায় যায়।

---

# এই architecture মনে রাখো

```text
                    PRODUCER
                       │
                       │ publish()
                       ↓
                ┌──────────────┐
                │   EXCHANGE   │
                │order_exchange│
                └───────┬──────┘
                        │
                 routing key
                 order.created
                    /       \
                   /         \
                  ↓           ↓
           email_queue   inventory_queue
                ↓               ↓
          Email Worker    Inventory Worker
                ↓               ↓
              ACK             ACK
```

এটাই RabbitMQ-এর **Exchange + Queue + Routing Key** concept।

এর পরের গুরুত্বপূর্ণ step হবে **`fanout` exchange**, যেখানে routing key না দিয়েও একটি message একাধিক queue-তে broadcast করা যায়। তারপর আমরা **Topic Exchange (`order.*`, `payment.*`)** এবং শেষে **Dead Letter Queue + Retry** দেখব—এগুলো production-level RabbitMQ-তে খুব গুরুত্বপূর্ণ।
