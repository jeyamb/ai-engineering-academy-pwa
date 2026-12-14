var e={day:2,phase:1,title:`Neural Networks`,tagline:`Neurons, layers, weights, biases and activations — and how backpropagation trains them — built from scratch with NumPy.`,estimatedMinutes:120,objectives:[`Describe an artificial neuron as a weighted sum plus bias followed by a non-linear activation.`,`Explain why stacking layers needs non-linear activation functions (ReLU, sigmoid, tanh, GELU).`,`Trace a forward pass through a small multi-layer perceptron using matrix shapes.`,`Explain backpropagation as the chain rule applied layer by layer, and what gradient descent does with the result.`,`Train a network that learns XOR, first in NumPy and then in PyTorch.`],introduction:`A neural network is a function built from many simple, identical pieces called **neurons**, arranged in **layers**. Each neuron does something almost trivial: multiply its inputs by weights, add them up, add a bias, and pass the result through a non-linear function. The power comes from composition — thousands to billions of these pieces, with weights tuned by training.

Yesterday you fitted a line with two parameters. A neural network is the same idea — parameters, a loss, gradient descent — but with a function family flexible enough to approximate almost any input-output mapping, given enough neurons and data.

Every model you will use in this course — embedding models, transformers, LLMs, the ONNX models you will run from C++ — is a neural network. Understanding the forward pass (inference) and backward pass (training) at the level of matrix shapes is what lets you reason about memory, compute cost and performance later.`,whyItExists:`Linear models can only draw straight decision boundaries. Many real problems are not linearly separable; the classic minimal example is **XOR**: output 1 when exactly one input is 1. No single straight line separates the XOR classes, and in 1969 Minsky and Papert showed the single-layer **perceptron** could not learn it, which cooled interest in neural networks for years.

The fix is **hidden layers** with **non-linear activations**: the first layer bends and re-maps the input space so that the next layer can separate it with a straight line. The **universal approximation theorem** formalises this: a network with one hidden layer and enough neurons can approximate any continuous function on a bounded domain. In practice, *deep* (many-layer) networks learn such functions far more efficiently than very wide shallow ones.

The missing piece until the 1980s was an efficient way to compute how every weight should change: **backpropagation**, popularised by Rumelhart, Hinton and Williams in 1986.`,problemItSolves:`Neural networks solve the problem of **learning complex, non-linear functions from raw data** without hand-designed features.

Backpropagation solves a second, engineering problem: **computing gradients for millions or billions of parameters efficiently**. Calculating each parameter's gradient independently would cost one forward pass per parameter. Backpropagation computes *all* gradients in roughly the cost of one extra backward pass, by reusing intermediate results from the forward pass — the same trick as dynamic programming / memoisation.`,internalWorking:"#### One neuron\n\nFor inputs `x = [x1, x2, …, xn]`, weights `w` and bias `b`:\n\n```text\nz = w1*x1 + w2*x2 + ... + wn*xn + b      (pre-activation, a dot product)\na = activation(z)                         (output)\n```\n\n#### A layer is a matrix multiplication\n\nPut the weights of all neurons of a layer into a matrix `W` of shape `(inputs, outputs)`. For a **batch** of B inputs stacked as rows of `X` (shape `(B, inputs)`):\n\n```text\nZ = X @ W + b        # (B, inputs) @ (inputs, outputs) -> (B, outputs)\nA = activation(Z)    # applied element-wise\n```\n\nThis is why GPUs matter: neural network inference and training are dominated by large matrix multiplications (GEMM), exactly what GPUs and SIMD units are built for.\n\n#### Activation functions\n\n- **Sigmoid** `1 / (1 + e^-z)`: squashes to (0, 1). Used for probabilities in binary outputs; in deep stacks its gradients vanish.\n- **Tanh**: squashes to (−1, 1), zero-centred.\n- **ReLU** `max(0, z)`: cheap, does not saturate for positive inputs; the default for many years.\n- **GELU / SiLU (Swish)**: smooth ReLU-like functions used in transformers and modern LLMs.\n- **Softmax** (output layer for multi-class): turns a vector of scores into probabilities that sum to 1. LLMs use softmax over the whole vocabulary to pick the next token.\n\nWithout non-linearity, `W2 @ (W1 @ x)` equals `(W2 @ W1) @ x` — a single linear layer. Depth would be useless.\n\n#### Training: forward, loss, backward, update\n\n1. **Forward pass:** compute outputs layer by layer, *keeping* intermediate values (activations).\n2. **Loss:** compare outputs with targets — mean squared error for regression, **cross-entropy** for classification (and for LLM next-token prediction).\n3. **Backward pass (backpropagation):** apply the chain rule from the loss back through each layer. For a layer `Z = X @ W + b` with upstream gradient `dZ`: `dW = Xᵀ @ dZ`, `db = sum(dZ over batch)`, and `dX = dZ @ Wᵀ` is passed further back.\n4. **Update:** `W -= learning_rate * dW` (or a smarter optimiser such as **Adam**, which adapts the step size per parameter).\n\nTraining works on **mini-batches** (e.g. 32–4096 examples) — a compromise between noisy single-example updates and expensive full-dataset updates. This is **stochastic gradient descent (SGD)**.\n\n#### Memory implication (important for infrastructure)\n\nTraining must store activations for the backward pass plus gradients and optimiser state (Adam keeps two extra values per parameter). Training memory is therefore several times the model size, whereas inference only needs the weights plus temporary activations. You will use this on Day 33 when sizing GPUs.",architecture:{overview:`A **multi-layer perceptron (MLP)** — also called a fully connected or feed-forward network — is the simplest deep network. Transformers (Day 3) contain MLP blocks inside every layer, so this structure appears everywhere.`,diagram:`
  input layer        hidden layer (ReLU)       output layer (sigmoid)
   (2 values)          (8 neurons)               (1 probability)

    x1 ──┐         ┌── h1 ──┐
         ├── W1 ───┼── h2 ──┼── W2 ──> y_hat = sigmoid(z)
    x2 ──┘  (2x8)  ├── ...  │  (8x1)
                   └── h8 ──┘

 FORWARD:  X(B,2) @ W1(2,8) + b1 -> Z1(B,8) -> ReLU -> A1(B,8)
           A1(B,8) @ W2(8,1) + b2 -> Z2(B,1) -> sigmoid -> Y_hat(B,1)
 LOSS:     binary cross-entropy(Y_hat, Y)
 BACKWARD: dZ2 = Y_hat - Y
           dW2 = A1^T @ dZ2      dA1 = dZ2 @ W2^T
           dZ1 = dA1 * (Z1 > 0)  dW1 = X^T @ dZ1
 UPDATE:   W -= lr * dW   (for every W and b)
`,steps:[`Initialise weights with small random values (not zeros, or all neurons in a layer learn the same thing — "symmetry").`,`Run a forward pass on a mini-batch and cache intermediate activations.`,`Compute the loss against the targets.`,`Backpropagate: compute gradients for every weight using the chain rule and the cached activations.`,`Update weights with an optimiser (SGD, Adam).`,`Repeat for many mini-batches and epochs, monitoring validation loss to stop before overfitting.`]},terminology:[{term:`Neuron`,definition:`A unit computing a weighted sum of inputs plus a bias, followed by a non-linear activation.`},{term:`Weight`,definition:`A learned multiplier on an input connection. Most of a model's parameters are weights.`},{term:`Bias`,definition:`A learned constant added to the weighted sum, letting the activation shift left or right.`},{term:`Activation function`,definition:`A non-linear function (ReLU, GELU, sigmoid, tanh) applied to the pre-activation; it gives networks their expressive power.`},{term:`Layer`,definition:`A group of neurons computed together, implemented as a matrix multiplication plus bias plus activation.`},{term:`Forward pass`,definition:`Computing outputs from inputs through all layers. Inference is just the forward pass.`},{term:`Backpropagation`,definition:`Efficient computation of the gradient of the loss with respect to every parameter using the chain rule, from the output backwards.`},{term:`Loss function`,definition:`A scalar measure of error, e.g. mean squared error or cross-entropy, that training minimises.`},{term:`Cross-entropy`,definition:`The standard classification loss: the negative log of the probability the model assigned to the correct class.`},{term:`Epoch / mini-batch`,definition:`An epoch is one pass over the training set; a mini-batch is the subset used for one gradient update.`},{term:`Learning rate`,definition:`The step size for parameter updates; the most important training hyperparameter.`},{term:`Adam`,definition:`A widely used optimiser that adapts per-parameter step sizes using running averages of gradients and squared gradients.`},{term:`Vanishing gradient`,definition:`Gradients shrinking towards zero through many layers (e.g. with sigmoid), stalling learning in early layers.`}],realWorldExamples:[`**Image classification** with convolutional neural networks (CNNs): detecting defects on a production line from camera images.`,`**Speech-to-text** models use neural networks to map audio spectrograms to characters or tokens.`,`**Tabular risk scoring:** small MLPs (or gradient-boosted trees, often a strong competitor on tabular data) predict churn or fraud.`,`**Every transformer layer** in an LLM contains an MLP block (often 2/3 of the layer's parameters) that applies the same neuron maths to each token.`,`**On-device models** (keyword spotting, face unlock) are small neural networks optimised to run on phone NPUs.`],cppBridge:`**A layer is a GEMM.** If you have written or used BLAS (\`cblas_sgemm\`), Eigen or a hand-vectorised matrix multiply, you already know the hot loop of every neural network:

\`\`\`cpp
// Z = X * W + b   with row-major X (B x in), W (in x out)
for (int i = 0; i < B; ++i)
  for (int j = 0; j < out; ++j) {
    float acc = b[j];
    for (int k = 0; k < in; ++k) acc += X[i*in + k] * W[k*out + j];
    Z[i*out + j] = std::max(0.0f, acc);   // fused ReLU
  }
\`\`\`

Useful parallels:

- **Forward pass ≈ a pure function call chain**; backpropagation ≈ automatic differentiation that records the call graph and walks it in reverse — like an undo stack of operations.
- **Fusing operations** (GEMM + bias + activation in one loop, as above) avoids writing intermediates to memory. Inference runtimes such as ONNX Runtime and TensorRT do exactly this ("kernel fusion").
- **Memory layout matters**: row-major vs column-major, contiguous tensors, alignment — the same cache concerns you know from C++.
- **float32 vs float16/bfloat16/int8** is a precision/performance trade-off you will meet in quantization (Day 41).`,implementation:`We will implement a 2-8-1 network that learns XOR, in two ways:

1. **NumPy from scratch**: forward pass, binary cross-entropy loss, manual backpropagation and gradient descent. This shows every matrix shape.
2. **PyTorch**: the same network in ~15 lines, using \`autograd\` to compute gradients automatically. This is how real models are written.

Setup:

\`\`\`bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate     Linux/macOS: source .venv/bin/activate
pip install numpy
pip install torch --index-url https://download.pytorch.org/whl/cpu   # CPU-only build, smaller download
\`\`\`

Watch for: the loss decreasing towards 0, the predictions approaching \`[0, 1, 1, 0]\`, and what happens if you remove the ReLU (the network can no longer learn XOR).`,codeExamples:[{id:`numpy-xor`,title:`xor_numpy.py — a neural network from scratch`,language:`python`,code:`import numpy as np

rng = np.random.default_rng(0)
X = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=np.float64)
Y = np.array([[0], [1], [1], [0]], dtype=np.float64)

# Parameters: 2 inputs -> 8 hidden (ReLU) -> 1 output (sigmoid)
W1 = rng.normal(0, 1.0, size=(2, 8)); b1 = np.zeros((1, 8))
W2 = rng.normal(0, 1.0, size=(8, 1)); b2 = np.zeros((1, 1))
lr = 0.1

def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))

for step in range(5001):
    # Forward pass (keep intermediates for backprop)
    Z1 = X @ W1 + b1
    A1 = np.maximum(0, Z1)                 # ReLU
    Z2 = A1 @ W2 + b2
    Y_hat = sigmoid(Z2)

    # Binary cross-entropy loss (clip to avoid log(0))
    p = np.clip(Y_hat, 1e-9, 1 - 1e-9)
    loss = -np.mean(Y * np.log(p) + (1 - Y) * np.log(1 - p))

    # Backward pass (chain rule), averaged over the batch of 4
    n = X.shape[0]
    dZ2 = (Y_hat - Y) / n                  # dLoss/dZ2 for sigmoid + BCE
    dW2 = A1.T @ dZ2;  db2 = dZ2.sum(axis=0, keepdims=True)
    dA1 = dZ2 @ W2.T
    dZ1 = dA1 * (Z1 > 0)                   # ReLU derivative
    dW1 = X.T @ dZ1;   db1 = dZ1.sum(axis=0, keepdims=True)

    # Gradient descent update
    W1 -= lr * dW1; b1 -= lr * db1
    W2 -= lr * dW2; b2 -= lr * db2

    if step % 1000 == 0:
        print(f"step {step:4d}  loss {loss:.4f}")

print("predictions:", Y_hat.round(3).ravel())`,walkthrough:[{lines:`3-5`,text:"The four XOR examples. `X` has shape (4, 2): a batch of 4 rows, 2 features. `Y` has shape (4, 1)."},{lines:`8-9`,text:"Random initial weights (normal distribution). `W1` is (2, 8): 2 inputs to 8 hidden neurons. Biases start at zero; weights must not, or all hidden neurons would stay identical."},{lines:`10`,text:`Learning rate for plain gradient descent.`},{lines:`12-13`,text:`Sigmoid turns the final score into a probability between 0 and 1.`},{lines:`17-20`,text:`Forward pass: matrix multiply, add bias (NumPy broadcasts the (1, 8) bias over 4 rows), ReLU, second layer, sigmoid. Shapes: (4,2)@(2,8)→(4,8); (4,8)@(8,1)→(4,1).`},{lines:`23-24`,text:"Binary cross-entropy: heavily penalises confident wrong answers. Clipping avoids `log(0)` = −inf."},{lines:`28`,text:"A convenient result: for sigmoid output + binary cross-entropy, the gradient of the loss w.r.t. the pre-activation Z2 simplifies to `Y_hat − Y`. Dividing by n matches the mean in the loss."},{lines:`29`,text:"Gradient for layer-2 weights: `A1ᵀ @ dZ2` has shape (8,4)@(4,1)→(8,1), the same shape as W2 — a good sanity check for any backprop code."},{lines:`30-31`,text:`Propagate the gradient to the hidden activations, then through ReLU: its derivative is 1 where Z1 > 0 and 0 elsewhere, so the boolean mask multiplies it.`},{lines:`32`,text:`Gradient for layer-1 weights: (2,4)@(4,8)→(2,8), the shape of W1.`},{lines:`35-36`,text:`Update every parameter against its gradient.`},{lines:`41`,text:`After training the predictions should be close to [0, 1, 1, 0].`}],runNote:'`pip install numpy`, then `python xor_numpy.py`. The loss drops from about 0.7 to near 0 and the predictions approach [0, 1, 1, 0]. With an unlucky initialisation a ReLU network can get stuck ("dead" neurons); change the seed if so.'},{id:`torch-xor`,title:`xor_torch.py — the same network in PyTorch`,language:`python`,code:`import torch
from torch import nn

torch.manual_seed(0)
X = torch.tensor([[0., 0.], [0., 1.], [1., 0.], [1., 1.]])
Y = torch.tensor([[0.], [1.], [1.], [0.]])

model = nn.Sequential(
    nn.Linear(2, 8),
    nn.ReLU(),
    nn.Linear(8, 1),
)
loss_fn = nn.BCEWithLogitsLoss()           # sigmoid + BCE, numerically stable
opt = torch.optim.Adam(model.parameters(), lr=0.05)

for step in range(1001):
    logits = model(X)                      # forward pass
    loss = loss_fn(logits, Y)
    opt.zero_grad()                        # clear old gradients
    loss.backward()                        # backpropagation (autograd)
    opt.step()                             # update parameters
    if step % 200 == 0:
        print(f"step {step:4d}  loss {loss.item():.4f}")

with torch.no_grad():                      # inference: no gradient tracking
    print(torch.sigmoid(model(X)).round(decimals=3).squeeze())
print("parameters:", sum(p.numel() for p in model.parameters()))`,walkthrough:[{lines:`1-2`,text:"`torch` provides tensors (n-dimensional arrays on CPU or GPU) and autograd; `nn` contains layers and losses."},{lines:`4-6`,text:"Same data as tensors. `torch.manual_seed` makes the random initialisation reproducible."},{lines:`8-12`,text:"`nn.Sequential` chains layers. `nn.Linear(2, 8)` holds a weight matrix and a bias and computes `x @ Wᵀ + b`."},{lines:`13`,text:'`BCEWithLogitsLoss` applies sigmoid inside the loss in a numerically stable way, so the model outputs raw scores ("logits").'},{lines:`14`,text:`Adam optimiser over all model parameters. It usually converges faster than plain SGD.`},{lines:`17-18`,text:`Forward pass and loss. PyTorch records every operation in a computation graph.`},{lines:`19`,text:`Gradients accumulate by default, so they must be zeroed every step.`},{lines:`20`,text:"`backward()` runs backpropagation through the recorded graph and stores `.grad` on every parameter — the manual code from the NumPy version, automated."},{lines:`21`,text:`Optimiser applies the update rule to every parameter.`},{lines:`25-26`,text:"`torch.no_grad()` disables graph recording for inference, saving memory and time — exactly what serving systems do."},{lines:`27`,text:`Count parameters: 2·8+8 + 8·1+1 = 33. An LLM has billions; the counting is the same.`}],runNote:"Install the CPU build: `pip install torch --index-url https://download.pytorch.org/whl/cpu`. Expected: loss falls towards ~0.00 and predictions ≈ [0, 1, 1, 0]; parameters: 33."}],exercises:[{title:`Remove the non-linearity`,level:`beginner`,task:'In `xor_torch.py` delete `nn.ReLU()`. Train again. What loss does it reach and what are the predictions? Explain using the "linear layers collapse" argument.',hint:`Two stacked linear layers are equivalent to one linear layer.`,solution:`The loss plateaus around 0.693 (= ln 2) and every prediction is about 0.5: the model is linear and XOR is not linearly separable, so the best it can do is output 0.5 everywhere.`},{title:`Check gradient shapes`,level:`intermediate`,task:"Add `assert dW1.shape == W1.shape` (and the same for every parameter) to the NumPy code. Then change the hidden size to 16 and confirm all shapes still match. Write down the shape of every tensor in the forward and backward pass for a batch size B.",solution:`X (B,2), W1 (2,H), Z1/A1 (B,H), W2 (H,1), Z2/Y_hat (B,1). Backward: dZ2 (B,1), dW2 (H,1), dA1 (B,H), dZ1 (B,H), dW1 (2,H). Each gradient has exactly its parameter's shape.`},{title:`Numerical gradient check`,level:`advanced`,task:"Verify your backprop: for one element of W1, compute `(loss(W1 + ε) − loss(W1 − ε)) / (2ε)` with ε = 1e-5 and compare it to `dW1` for that element (use the loss before averaging consistently). They should agree to ~1e-6 relative error.",hint:"Write a `loss_of(W1, b1, W2, b2)` function that only runs the forward pass and returns the loss.",solution:`Central-difference gradient checking is the standard way to debug hand-written backprop. A mismatch usually means a missing transpose, a forgotten 1/n, or the wrong activation derivative.`}],commonMistakes:[`Initialising all weights to zero: every neuron in a layer computes the same thing and receives the same gradient, so they never differentiate.`,"Forgetting `optimizer.zero_grad()` in PyTorch, so gradients from previous steps accumulate.","Running inference without `torch.no_grad()` / `model.eval()`, wasting memory and, for layers like dropout or batch norm, producing different outputs.","Applying sigmoid in the model *and* using `BCEWithLogitsLoss` (double sigmoid) — a silent accuracy bug.","Choosing a learning rate that is too high (loss becomes `nan`) or too low (training appears stuck).",`Confusing parameters (learned) with hyperparameters (chosen: layer sizes, learning rate, batch size).`],industryUseCases:[`**Inference optimisation teams** fuse layer operations, choose memory layouts and lower precision — all built on understanding the forward pass as GEMMs.`,`**ML platform engineers** size training jobs: parameters + gradients + optimiser state + activations determine GPU memory and how many GPUs a job needs.`,`**Embedded/edge teams** deploy small MLPs and CNNs on microcontrollers and NPUs for sensing and anomaly detection.`,`**Recommendation systems** use deep networks combining embeddings and MLP layers to rank items.`],interviewQuestions:[{question:`Why do neural networks need non-linear activation functions?`,answer:`Without them, any stack of linear layers collapses into a single linear transformation, so depth adds no expressive power. Non-linearities let networks represent curved decision boundaries and compose features hierarchically.`},{question:`Explain backpropagation in simple terms.`,answer:`After a forward pass computes the loss, backpropagation applies the chain rule from the loss backwards through each layer, reusing cached activations, to compute the gradient of the loss with respect to every parameter. Its cost is about the same order as the forward pass, which is what makes training huge networks feasible.`},{question:`Why is training more memory-intensive than inference?`,answer:`Training stores activations from the forward pass for use in the backward pass, plus a gradient for every parameter and optimiser state (Adam keeps two moments per parameter). Inference needs only the weights and transient activations, so it uses a fraction of the memory.`},{question:`What is the difference between SGD and Adam?`,answer:`SGD updates parameters with a single global learning rate times the gradient (optionally with momentum). Adam keeps running averages of gradients and squared gradients per parameter and scales each update accordingly, which usually converges faster and needs less tuning, at the cost of extra memory.`},{question:`What is the vanishing gradient problem and how is it mitigated?`,answer:`When gradients are repeatedly multiplied by small derivatives (e.g. saturated sigmoids) across many layers, they shrink towards zero and early layers stop learning. Mitigations include ReLU-family activations, careful initialisation, normalisation layers and residual connections — all used in transformers.`}],checkpoint:[`Write the computation of one dense layer for a batch in matrix form and give all shapes.`,`What does the ReLU derivative look like, and how is it used in the backward pass?`,`Why does a network with only linear layers fail on XOR?`,`List the four steps of one training iteration.`,`Why must weights be initialised randomly?`],summary:[`Neuron = weighted sum + bias + non-linear activation; a layer = matrix multiply + bias + activation.`,`Non-linear activations (ReLU, GELU, sigmoid, tanh) make depth useful; softmax turns scores into class probabilities.`,`Training loop: forward → loss → backward (chain rule) → update; repeated over mini-batches and epochs.`,`Backpropagation computes all gradients in about one backward pass by reusing forward activations.`,`Inference is just the forward pass; it is dominated by GEMMs, which is why GPUs and optimised kernels matter.`,`Training memory ≫ inference memory (activations, gradients, optimiser state).`],resources:[{title:`PyTorch: Learn the Basics`,url:`https://docs.pytorch.org/tutorials/beginner/basics/intro.html`,note:`official tutorial covering tensors, autograd and training loops`},{title:`PyTorch: Automatic differentiation with torch.autograd`,url:`https://docs.pytorch.org/tutorials/beginner/basics/autogradqs_tutorial.html`},{title:`NumPy: the absolute basics for beginners`,url:`https://numpy.org/doc/stable/user/absolute_beginners.html`},{title:`Google ML Crash Course: Neural networks`,url:`https://developers.google.com/machine-learning/crash-course/neural-networks`}],versionNotes:[`PyTorch install commands differ by OS, CUDA version and release; use the selector on pytorch.org ("Get Started") for a GPU build.`,`The documentation domain moved to docs.pytorch.org; older links on pytorch.org/tutorials redirect there.`]};export{e as default};