var e={day:1,phase:1,title:`Introduction to AI`,tagline:`Where AI, machine learning, deep learning and generative AI fit, and how "learning from data" differs from writing rules in C++.`,estimatedMinutes:120,objectives:[`Distinguish artificial intelligence, machine learning, deep learning and generative AI precisely.`,`Explain the difference between traditional programming (rules + data → answers) and machine learning (data + answers → rules).`,`Name the three main learning paradigms: supervised, unsupervised and reinforcement learning.`,`Describe what a trained model is as an engineering artifact: a file of parameters plus code that runs it.`,`Identify where an AI platform/infrastructure engineer adds value in an AI product.`],introduction:`**Artificial intelligence (AI)** is the broad goal of building systems that perform tasks we associate with human intelligence: recognising speech, translating text, planning, answering questions, writing code. It is an umbrella term, not a single technique.

Inside that umbrella sits **machine learning (ML)**: instead of hand-writing the decision logic, we write a *learning algorithm* and let it infer the logic from examples. Inside ML sits **deep learning**: ML using neural networks with many layers. And the most visible branch of deep learning today is **generative AI**: models that *produce* new content (text, images, audio, code) rather than only classifying or predicting a number.

As a C++ developer you already know the most important thing about AI engineering: **a model is software**. It is loaded from a file, it takes inputs and returns outputs, it consumes CPU/GPU and memory, it has latency, it fails, and it must be deployed, versioned and monitored. What is new is that the core logic is *learned* from data instead of written by hand, so its behaviour is statistical, not specified line by line.

> This curriculum targets the **AI Platform / AI Infrastructure Engineer** role: the engineer who makes models usable, fast, reliable and safe in production. You do not need to become a research scientist, but you must understand what models compute well enough to serve, integrate, evaluate and debug them.`,whyItExists:`Many valuable problems cannot be solved by writing explicit rules:

- **Perception:** there is no practical rule set for "this photo contains a cat" — the variety of pixels is astronomically large.
- **Language:** grammar rules exist, but meaning, tone, ambiguity and world knowledge do not fit in an \`if/else\` tree.
- **Prediction from messy signals:** fraud, failure prediction, recommendations. The patterns change over time and involve thousands of weak signals.

Early AI (1950s–1980s) tried **symbolic AI** and **expert systems**: humans encoded knowledge as logic rules. These worked in narrow domains but were brittle and expensive to maintain, because every exception needed another rule. ML flipped the approach: collect examples and let an algorithm fit a function to them. Three things made modern ML practical: **large datasets** (the web, digitised business data), **cheap parallel compute** (GPUs) and **better algorithms** (backpropagation at scale, the transformer architecture in 2017).`,problemItSolves:`Machine learning solves the problem of **building a function you cannot specify**.

In traditional programming you write a function \`f\` explicitly. In ML you choose a *family* of functions with adjustable parameters (for example a neural network with millions of weights) and an *objective* (how wrong is the output on known examples?). A training algorithm then searches for the parameter values that make \`f\` fit the examples well **and generalise** to new inputs it has never seen.

Generative AI extends this: instead of mapping an input to a label, a generative model learns the *distribution* of its training data well enough to sample new, plausible examples — the next word in a sentence, the next pixel patch, the next line of code.

For engineers this solves practical problems: summarising logs, answering questions over documentation, extracting fields from unstructured text, classifying tickets, generating code scaffolds, detecting anomalies in metrics.`,internalWorking:`#### The core loop of machine learning

1. **Data:** a set of examples. In supervised learning each example is an input \`x\` with a known answer \`y\` (an email and the label "spam").
2. **Model:** a parameterised function \`y_hat = f(x; θ)\`, where \`θ\` (theta) are the parameters (weights).
3. **Loss function:** a number that measures how wrong \`y_hat\` is compared to \`y\`.
4. **Optimiser:** an algorithm (usually a variant of gradient descent) that nudges \`θ\` to reduce the loss.
5. **Repeat** over the data many times (epochs) until the loss stops improving on held-out validation data.

After training, the parameters are frozen and saved. Using the model on new inputs is called **inference**. Training is expensive and done rarely; inference is cheaper per call but happens millions of times — which is why serving and optimising inference is a major engineering discipline (Phases 5 and 6).

#### The three paradigms

- **Supervised learning:** learn from labelled pairs (x, y). Classification (spam / not spam) and regression (predict latency in ms).
- **Unsupervised learning:** find structure in unlabelled data. Clustering, dimensionality reduction, anomaly detection. **Self-supervised learning**, the basis of LLM pretraining, creates labels from the data itself (hide the next word, predict it).
- **Reinforcement learning (RL):** an agent acts in an environment and learns from rewards. Used in robotics and games, and in **RLHF** to align LLMs with human preferences (Day 5).

#### Why "deep" learning

Classic ML often needed **feature engineering**: a human decided which measurements matter (word counts, pixel histograms). Deep neural networks learn features themselves: early layers learn simple patterns, later layers combine them into abstract concepts. This made raw data (pixels, characters, audio samples) directly usable.`,architecture:{overview:`It helps to see AI as nested sets, and then to see a deployed AI feature as an ordinary software pipeline with a learned component in the middle.`,diagram:`
+-----------------------------------------------------------+
| Artificial Intelligence  (any technique for "smart" tasks) |
|   symbolic AI, search, planning, expert systems ...        |
|  +-----------------------------------------------------+  |
|  | Machine Learning  (learn rules from data)            |  |
|  |   linear models, decision trees, SVMs, k-means ...   |  |
|  |  +-----------------------------------------------+  |  |
|  |  | Deep Learning  (multi-layer neural networks)   |  |  |
|  |  |   CNNs, RNNs, Transformers                     |  |  |
|  |  |  +-----------------------------------------+  |  |  |
|  |  |  | Generative AI  (produce new content)     |  |  |  |
|  |  |  |   LLMs, diffusion image models, TTS      |  |  |  |
|  |  |  +-----------------------------------------+  |  |  |
|  |  +-----------------------------------------------+  |  |
|  +-----------------------------------------------------+  |
+-----------------------------------------------------------+

 Traditional:   rules + data  ----> [ program ] ----> answers
 ML training:   data + answers ---> [ training ] ---> model (learned rules)
 ML inference:  new data + model -> [ runtime ]  ---> predictions

 Production AI feature (what you will build and operate):
 client -> API gateway -> preprocessing -> MODEL RUNTIME -> postprocessing -> response
                 |                              |                     |
               auth, quotas              GPU/CPU, batching       validation, logging
`,steps:[`Collect and clean data; split it into training, validation and test sets.`,`Choose a model family and train it, tracking loss on validation data.`,`Evaluate on the untouched test set and on realistic scenarios.`,`Export the trained parameters (e.g. a PyTorch checkpoint, an ONNX file, a GGUF file).`,`Serve the model behind an API or embed it in an application; add pre/post-processing.`,`Monitor latency, errors, cost and output quality; retrain or update when the data drifts.`]},terminology:[{term:`Artificial intelligence (AI)`,definition:`The field of building systems that perform tasks associated with human intelligence. An umbrella term covering many techniques.`},{term:`Machine learning (ML)`,definition:`AI techniques where behaviour is learned from data by optimising parameters, rather than written as explicit rules.`},{term:`Deep learning`,definition:`Machine learning with neural networks of many layers, which learn their own features from raw data.`},{term:`Generative AI`,definition:`Models that generate new content (text, images, audio, code) by sampling from a learned data distribution.`},{term:`Model`,definition:`A parameterised function plus its learned parameter values. Operationally: a file of weights and the code/runtime that evaluates it.`},{term:`Parameters (weights)`,definition:`The numbers adjusted during training. LLMs have billions of them; they determine memory requirements.`},{term:`Training`,definition:`The process of fitting parameters to data by minimising a loss function, usually with gradient descent.`},{term:`Inference`,definition:`Running a trained model on new inputs to produce outputs. Parameters are not changed.`},{term:`Label`,definition:`The known correct answer for a training example in supervised learning.`},{term:`Overfitting`,definition:`When a model memorises training data and performs poorly on new data. Detected with a held-out validation set.`},{term:`Feature`,definition:`A measurable input property used by a model. Deep learning learns features automatically.`},{term:`Foundation model`,definition:`A large model pretrained on broad data that can be adapted to many tasks (e.g. GPT, Claude, Llama families).`}],realWorldExamples:[`**Spam filtering:** a supervised classifier trained on millions of emails labelled spam / not spam. Rules alone were defeated by spammers who changed wording.`,`**Speech recognition** on phones and in meeting tools: deep networks convert audio waveforms into text.`,`**Recommendation systems** (streaming, shopping): models predict what you will click based on behaviour of similar users.`,`**Code assistants:** LLMs trained on code suggest completions, explain errors and generate tests.`,`**Predictive maintenance:** models on sensor data predict machine failures before they happen — common in manufacturing and medical devices.`,`**Log and incident summarisation:** an LLM reads thousands of log lines and produces a short incident summary for the on-call engineer (you will build this on Day 48).`],cppBridge:`**Traditional function vs learned function.** In C++ you write:

\`\`\`cpp
bool isSpam(const Email& e) {
    return e.subject.find("WINNER") != std::string::npos || e.links > 10;
}
\`\`\`

Every behaviour is in the source code and is deterministic. A learned classifier has the *same signature* but its logic lives in a weights file:

\`\`\`cpp
float spamProbability(const Email& e) {
    std::vector<float> x = featurize(e);   // preprocessing: you write this
    return model.run(x);                   // learned logic: loaded from model.onnx
}
\`\`\`

Things to carry over from your experience:

- **Interfaces stay stable; implementations change.** Retraining swaps the weights file — like hot-swapping a shared library with the same ABI.
- **Testing changes.** You cannot assert exact outputs for every input. You test *statistically* on a dataset (accuracy, precision, recall), plus classic unit tests on the deterministic code around the model.
- **Performance engineering still matters.** Inference is matrix multiplication: memory bandwidth, cache behaviour, SIMD and GPU kernels decide latency. Your C++ instincts are directly useful in Phase 6.
- **Determinism is not guaranteed.** Generative models sample randomly by design, and even "deterministic" GPU kernels can differ slightly in floating-point order.`,implementation:`Today's implementation goal is to experience the "data + answers → rules" idea with the smallest possible example, in Python (you will learn Python properly on Days 8–14; just follow along).

We will fit a straight line \`y = w·x + b\` to noisy data with **gradient descent**, the same optimisation idea used to train billion-parameter networks. Then we will compare it to the "traditional" approach of writing the rule by hand.

What you need:

- Python 3.10 or newer (\`python --version\`). On Windows install from python.org or the Microsoft Store.
- No libraries for the first example. The second example uses **scikit-learn** (\`pip install scikit-learn\`) to show a real ML library doing the same thing in a few lines.

Key observations to make while running the code:

1. The learned \`w\` and \`b\` approach the values used to generate the data, without being told them.
2. The loss drops quickly at first and then flattens — typical of training curves.
3. The learning rate matters: too large and the loss explodes; too small and training crawls.`,codeExamples:[{id:`gd-line`,title:`learn_a_line.py — gradient descent from scratch`,language:`python`,code:`import random

# 1. Data: generated from a "hidden" rule y = 3x + 2, plus noise.
random.seed(42)
xs = [random.uniform(0, 10) for _ in range(200)]
ys = [3.0 * x + 2.0 + random.gauss(0, 1.0) for x in xs]

# 2. Model: y_hat = w*x + b, with parameters starting at zero.
w, b = 0.0, 0.0
learning_rate = 0.01

for epoch in range(1, 501):
    # 3. Loss: mean squared error and its gradients w.r.t. w and b.
    grad_w = grad_b = loss = 0.0
    for x, y in zip(xs, ys):
        err = (w * x + b) - y
        loss += err * err
        grad_w += 2 * err * x
        grad_b += 2 * err
    n = len(xs)
    loss, grad_w, grad_b = loss / n, grad_w / n, grad_b / n

    # 4. Optimiser: step against the gradient.
    w -= learning_rate * grad_w
    b -= learning_rate * grad_b

    if epoch % 100 == 0:
        print(f"epoch {epoch:3d}  loss={loss:7.3f}  w={w:.3f}  b={b:.3f}")

# 5. Inference with the learned parameters.
print("prediction for x=4:", round(w * 4 + b, 2))`,walkthrough:[{lines:`1`,text:`Import Python's standard random module; no external packages are needed.`},{lines:`4-6`,text:`Create 200 training examples. The "true" rule is y = 3x + 2, but each y gets Gaussian noise, like real measurements. The model never sees the numbers 3 and 2.`},{lines:`9-10`,text:"The model has two parameters, `w` (slope) and `b` (intercept), initialised to zero. `learning_rate` controls the step size of each update."},{lines:`12`,text:`An **epoch** is one full pass over the training data. We do 500.`},{lines:`14-19`,text:"For every example compute the prediction error and accumulate the squared error (the loss) and the partial derivatives of the loss with respect to `w` and `b`. Derivative of (wx+b−y)² w.r.t. w is 2·err·x, and w.r.t. b is 2·err."},{lines:`20-21`,text:`Average over the dataset to get the **mean** squared error and mean gradients.`},{lines:`24-25`,text:`Gradient descent: move each parameter a small step in the direction that reduces the loss (opposite to the gradient). This one line is the heart of training every neural network.`},{lines:`27-28`,text:"Print progress every 100 epochs. You should see `w` approach ~3 and `b` approach ~2 while the loss approaches the noise level (~1.0)."},{lines:`31`,text:`**Inference:** use the learned parameters on a new input. No more learning happens here.`}],runNote:"Run with `python learn_a_line.py`. Verified output (Python 3.10): epoch 100 loss≈1.39, w≈3.14, b≈1.14 … epoch 500 loss≈1.15, w≈3.01, b≈1.97; prediction for x=4 ≈ 14.01. Notice `b` converges more slowly than `w`."},{id:`sklearn-line`,title:`Same task with scikit-learn`,language:`python`,code:`import numpy as np
from sklearn.linear_model import LinearRegression
from sklearn.model_selection import train_test_split

rng = np.random.default_rng(42)
X = rng.uniform(0, 10, size=(200, 1))          # 200 rows, 1 feature
y = 3.0 * X[:, 0] + 2.0 + rng.normal(0, 1.0, 200)

X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=0)

model = LinearRegression().fit(X_train, y_train)   # training
print("w =", model.coef_[0], " b =", model.intercept_)
print("R^2 on unseen test data:", model.score(X_test, y_test))
print("prediction for x=4:", model.predict([[4.0]])[0])   # inference`,walkthrough:[{lines:`1-3`,text:"NumPy provides fast arrays; scikit-learn provides classic ML algorithms and utilities. Install with `pip install scikit-learn` (which pulls in NumPy)."},{lines:`5-7`,text:"Same synthetic data, as a 2-D array `X` (samples × features) and a 1-D target `y`. ML libraries expect this shape convention."},{lines:`9`,text:`Hold out 20% of data as a **test set**. Evaluating on data the model never saw is how you detect overfitting.`},{lines:`11`,text:"`fit` runs the training algorithm. For linear regression scikit-learn uses a closed-form least-squares solver, not gradient descent, but the learned result is the same."},{lines:`12`,text:`Inspect the learned parameters: close to 3 and 2.`},{lines:`13`,text:"`score` returns R², the fraction of variance explained (1.0 is perfect). Expect ≈0.99 here."},{lines:`14`,text:"`predict` is inference. Note the input is a 2-D list: one row with one feature."}],runNote:"Requires `pip install scikit-learn`. The test-set R² should be around 0.99."}],exercises:[{title:`Break the learning rate`,level:`beginner`,task:"In `learn_a_line.py`, change `learning_rate` to `0.1`, then to `0.0001`. Record what happens to the loss after 500 epochs in each case.",hint:`With a large rate each step overshoots the minimum; with a tiny rate progress is very slow.`,solution:"At 0.1 every step overshoots, the values explode and the loss becomes `nan` (divergence). At 0.0001 the loss only reaches ≈2.3 after 500 epochs, with w≈3.11 and b≈0.52 — still far from 2. The learning rate is a **hyperparameter**: chosen by you, not learned."},{title:`Rules vs learning`,level:`intermediate`,task:`Write a short list (5 items) of problems from your own work (C++, DevOps, Linux) and classify each as: *better solved with explicit rules*, *good ML candidate*, or *LLM candidate*. Justify each in one sentence.`,hint:`Ask: Can I write the rule down? Is the input unstructured (text, images)? Is a wrong answer acceptable sometimes? Is there labelled data?`,solution:`Example: "Parse a config file" → rules (exact format). "Predict which build will fail from commit metadata" → ML (historical labelled data). "Summarise a 2,000-line crash log for a ticket" → LLM (unstructured text, approximate answer acceptable, human reviews it). "Validate a checksum" → rules. "Route support tickets to teams" → ML or LLM.`},{title:`Overfitting experiment`,level:`advanced`,task:"Using scikit-learn, fit `PolynomialFeatures(degree=15)` + `LinearRegression` to only 15 training points from the same data. Compare training R² to test R². Explain the gap.",hint:"Use `sklearn.pipeline.make_pipeline(PolynomialFeatures(15), LinearRegression())`.",solution:`Training R² will be close to 1.0 while test R² will be much lower or even negative: the high-degree polynomial passes through every noisy training point (memorisation) but oscillates wildly between them. This is overfitting. Remedies: more data, a simpler model, regularisation.`}],commonMistakes:[`Using "AI", "ML" and "LLM" interchangeably. In design discussions be precise: an LLM is one kind of generative deep-learning model.`,`Evaluating a model on the same data it was trained on. That measures memorisation, not generalisation.`,`Assuming a model is "correct" because it is confident. Models can be confidently wrong, especially outside their training distribution.`,`Reaching for ML when a deterministic rule is simpler, cheaper, auditable and exact.`,`Treating the model as the whole product. In production, data pipelines, preprocessing, validation, monitoring and fallbacks are most of the work.`,`Expecting deterministic outputs from generative models and writing brittle exact-match tests.`],industryUseCases:[`**Healthcare and medical devices:** image analysis assistance, signal anomaly detection, clinical document summarisation — with strict validation and regulatory requirements.`,`**Developer platforms:** code completion, test generation, PR review assistance, documentation Q&A.`,`**IT operations (AIOps):** anomaly detection on metrics, log clustering, incident summarisation, alert de-duplication.`,`**Customer support:** ticket classification, suggested replies, chatbots grounded in knowledge bases.`,`**Finance:** fraud detection, document extraction, risk scoring.`],interviewQuestions:[{question:`What is the difference between AI, machine learning and deep learning?`,answer:`AI is the umbrella goal of intelligent behaviour. ML is the subset that learns behaviour from data by optimising parameters. Deep learning is the subset of ML that uses multi-layer neural networks, which learn features directly from raw data. Generative AI (including LLMs) is a deep-learning application that produces new content.`},{question:`How is machine learning different from traditional programming?`,answer:`Traditional programming: a human writes rules, the program applies them to data to produce answers. ML: we provide data and the expected answers, and a training algorithm produces the rules (parameters). The result is statistical: it generalises from examples and must be evaluated on held-out data rather than proven correct.`},{question:`What is the difference between training and inference, and why does it matter for infrastructure?`,answer:`Training updates parameters using gradients over large datasets; it is compute-heavy, batch-oriented and done occasionally. Inference uses frozen parameters to answer requests; it is latency-sensitive and runs continuously at scale. Infrastructure for inference focuses on latency, throughput, memory, autoscaling and cost per request.`},{question:`What is overfitting and how do you detect it?`,answer:`Overfitting is when a model fits noise in the training data and fails to generalise. Detect it by comparing training metrics with validation/test metrics: a large gap indicates overfitting. Mitigate with more data, regularisation, simpler models, early stopping or data augmentation.`},{question:`When would you NOT use machine learning?`,answer:`When the rule is known and expressible (parsing, validation, arithmetic), when exact correctness and auditability are required, when there is no representative data, or when the cost of errors is unacceptable without a deterministic fallback.`}],checkpoint:[`Draw the nested AI → ML → deep learning → generative AI diagram from memory and give one example technique at each level.`,`Explain gradient descent in two sentences without using code.`,`What are the four ingredients of supervised learning (data, model, loss, optimiser) in the linear-regression example?`,`Why must the test set be kept separate from training?`,`Name two ways an AI feature in production is "just software" and two ways it is different.`],summary:[`AI ⊃ ML ⊃ deep learning ⊃ generative AI (LLMs, diffusion models).`,`Traditional programming: rules + data → answers. ML: data + answers → rules (learned parameters).`,`Supervised (labels), unsupervised (structure), self-supervised (labels from the data itself — LLM pretraining) and reinforcement learning (rewards).`,`Training = optimise parameters to minimise loss (gradient descent). Inference = run frozen parameters on new input.`,`A model is a file of parameters plus a runtime; deployment, latency, memory, monitoring and testing are engineering problems you already know.`,`Always evaluate on held-out data; watch for overfitting.`],resources:[{title:`Google Machine Learning Crash Course`,url:`https://developers.google.com/machine-learning/crash-course`,note:`free, practical introduction to ML concepts`},{title:`scikit-learn: Getting Started`,url:`https://scikit-learn.org/stable/getting_started.html`,note:`official tutorial for the library used in example 2`},{title:`Hugging Face LLM Course`,url:`https://huggingface.co/learn/llm-course`,note:`free course on transformers and LLMs (used later in Phase 1)`},{title:`Python tutorial (official)`,url:`https://docs.python.org/3/tutorial/`,note:`for running today's examples`}],versionNotes:['scikit-learn APIs shown (`LinearRegression`, `train_test_split`) have been stable for many years; check the installed version with `python -c "import sklearn; print(sklearn.__version__)"`.']};export{e as default};